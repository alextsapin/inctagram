import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { test } from 'node:test';

import { measureHeader, measureProfileHeader } from './measure-layout-in-browser.mjs';
import { runNavigationInChromium, waitFor } from './run-navigation-in-chromium.mjs';

const chromium = process.env.LAYOUT_CHROMIUM_PATH;
const screenshotDir = process.env.LAYOUT_SCREENSHOT_DIR;
const viewportWidths = [
    320, 360, 390, 639, 640, 767, 768, 1023, 1024, 1099, 1280, 1366, 1440, 1920, 2560,
];
const account = { userId: 'qa-1', username: 'qa-user', email: 'qa@example.com' };
const ownerAlias = account.username.toUpperCase();
const visitorProfile = 'ivan_petrov';
const longProfile = 'visitor_with_a_very_long_unbroken_profile_name'.repeat(2);
const clientProfiles = [ownerAlias, visitorProfile, longProfile];
const languageButton = 'header button[aria-label^="Language:"]';
const menu = 'nav[aria-label="More navigation"]';
const sidebar = 'nav[aria-label="Main navigation"]';
const moreButton = 'button[aria-label="More navigation"]';
const logoutButton = 'button[aria-haspopup="dialog"]';
const dialog = 'dialog:modal';
const longCaption = `https://example.com/${'long-path'.repeat(40)} ${'unbroken'.repeat(
    40,
)}`;
const post = {
    id: 'layout-test-post',
    description: longCaption,
    previewUrl: '/profile/avatar.png',
    photos: [{ id: 1, url: '/profile/avatar.png' }],
    likesCount: 0,
    commentsCount: 0,
    createdAt: '2026-01-10T12:00:00Z',
    author: { id: account.userId, username: account.username, avatarUrl: null },
};

const profile = username => ({
    uid: username.toLowerCase() === account.username ? account.userId : username,
    username,
    avatar: null,
    subscriptions: [],
    followers: 380,
    publications: 1,
    description: 'Public profile description',
});

const listen = async server => {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');

    return server.address().port;
};

test(
    'responsive navigation in the production React app',
    { skip: !chromium && 'set LAYOUT_CHROMIUM_PATH to run' },
    async t => {
        const profileOverrides = new Map();
        const getProfile = username => ({
            ...profile(username),
            ...profileOverrides.get(username),
        });
        let profileReady = Promise.withResolvers();
        const backend = createServer(async (request, response) => {
            const { pathname } = new URL(request.url, 'http://localhost');

            response.setHeader('Content-Type', 'application/json');

            if (pathname.endsWith('/profile')) {
                const username = decodeURIComponent(pathname.split('/')[3]);

                if (clientProfiles.includes(username)) {
                    response.writeHead(503).end('{}');

                    return;
                }

                if (!profileOverrides.has(username)) await profileReady.promise;
                response.end(JSON.stringify(getProfile(username)));

                return;
            }

            if (pathname === `/api/v1/post/${post.id}`) {
                response.end(JSON.stringify(post));

                return;
            }

            const items = pathname === `/api/v1/${account.userId}/posts` ? [post] : [];

            response.end(JSON.stringify({ items, nextCursor: null }));
        });
        const backendPort = await listen(backend);

        t.after(() => {
            profileReady.resolve();
            backend.closeAllConnections();
            backend.close();
        });

        execFileSync(process.execPath, ['scripts/prepare-standalone.mjs']);

        const portProbe = createServer();
        const port = await listen(portProbe);
        const origin = `http://127.0.0.1:${port}`;

        await new Promise(resolve => {
            portProbe.close(resolve);
        });

        const app = spawn(process.execPath, ['.next/standalone/server.js'], {
            env: {
                ...process.env,
                HOSTNAME: '127.0.0.1',
                PORT: String(port),
                NODE_ENV: 'production',
                SERVER_API_URL: `http://127.0.0.1:${backendPort}`,
            },
            stdio: 'ignore',
            windowsHide: true,
        });

        t.after(() => app.kill());
        await waitFor(
            () =>
                fetch(`${origin}/messenger`)
                    .then(response => response.ok)
                    .catch(() => false),
            'Next.js server',
        );

        const { send, evaluate, on } = await runNavigationInChromium(t, chromium);
        let signedIn = true;
        let currentUserReady = Promise.resolve();
        let browserProfileReady = Promise.resolve();
        let meStatus;
        let meRequests = 0;
        let meResponses = 0;
        let logoutRequest;
        let interceptionError;
        const respond = (requestId, responseCode, data) =>
            send('Fetch.fulfillRequest', {
                requestId,
                responseCode,
                responseHeaders: [
                    { name: 'Content-Type', value: 'application/json' },
                    { name: 'Access-Control-Allow-Origin', value: origin },
                    { name: 'Access-Control-Allow-Credentials', value: 'true' },
                    {
                        name: 'Access-Control-Allow-Headers',
                        value: 'Content-Type, Authorization, X-Client-IP',
                    },
                    { name: 'Access-Control-Allow-Methods', value: 'GET, POST, OPTIONS' },
                ],
                body: data
                    ? Buffer.from(JSON.stringify(data)).toString('base64')
                    : undefined,
            });

        on('Fetch.requestPaused', ({ requestId, request }) => {
            const { pathname } = new URL(request.url);
            const isMe = request.method === 'GET' && pathname === '/api/v1/auth/me';

            if (request.method === 'POST' && pathname.endsWith('/logout')) {
                logoutRequest = requestId;

                return;
            }

            const sendResponse = async () => {
                if (request.method === 'OPTIONS') return respond(requestId, 204);

                if (pathname === `/api/v1/post/${post.id}`) {
                    return respond(requestId, 200, post);
                }

                if (pathname.endsWith('/profile')) {
                    const username = decodeURIComponent(pathname.split('/')[3]);

                    await browserProfileReady;

                    return respond(requestId, 200, getProfile(username));
                }

                if (pathname === `/api/v1/${account.userId}/posts`) {
                    return respond(requestId, 200, { items: [post], nextCursor: null });
                }

                if (!isMe) return respond(requestId, 401, {});

                meRequests += 1;
                const status = meStatus ?? (signedIn ? 200 : 401);

                await currentUserReady;
                await respond(requestId, status, status === 200 ? account : undefined);
                meResponses += 1;

                return undefined;
            };

            sendResponse().catch(error => {
                interceptionError = error;
            });
        });
        await send('Fetch.enable', {
            patterns: [
                { urlPattern: '*/api/v1/auth/*' },
                { urlPattern: `*/api/v1/post/${post.id}` },
                { urlPattern: '*/api/v1/*/profile' },
                { urlPattern: `*/api/v1/${account.userId}/posts` },
            ],
        });

        const resize = (width, height = 850, deviceScaleFactor = 1) =>
            send('Emulation.setDeviceMetricsOverride', {
                width,
                height,
                deviceScaleFactor,
                mobile: false,
            });
        const check = (expression, description) =>
            waitFor(() => {
                assert.ifError(interceptionError);

                return evaluate(expression);
            }, description);
        const visible = selector =>
            `Array.from(document.querySelectorAll(${JSON.stringify(
                selector,
            )})).find(node => node.getClientRects().length)`;
        const measureWidths = measure =>
            viewportWidths.reduce(
                (previous, width) =>
                    previous.then(async measurements => {
                        await resize(width);
                        await check(`innerWidth === ${width}`, 'emulated viewport width');

                        return [...measurements, await measure(width)];
                    }),
                Promise.resolve([]),
            );
        const screenshot = async (filename, height) => {
            if (!screenshotDir) return;
            await mkdir(screenshotDir, { recursive: true });
            await check(
                `document.fonts.status === 'loaded' &&
                    [...document.querySelectorAll('header img, main section img[alt$=" avatar"]')]
                        .every(img => img.complete)`,
                'screenshot fonts and images',
            );
            const clip = await evaluate(
                `({x: 0, y: 0, width: innerWidth, height: ${height}, scale: 1})`,
            );
            const { data } = await send('Page.captureScreenshot', { clip });

            await writeFile(
                join(screenshotDir, `${filename}.png`),
                Buffer.from(data, 'base64'),
            );
        };
        const profileSkeleton = 'main [aria-label="Loading profile"]';
        const profileActions = 'main [data-profile-actions]';
        const placeholderItems = `${profileSkeleton} [data-profile-actions] > div`;
        const loadedProfile = username =>
            check(
                `document.querySelector('main h1')?.textContent === ${JSON.stringify(
                    username,
                )}`,
                'loaded profile heading',
            );
        const expectActionPlaceholders = async labels => {
            await check(
                `Boolean(${visible(profileSkeleton)}) &&
                    document.querySelectorAll('${placeholderItems}').length === ${
                    labels.length
                }`,
                `profile skeleton with ${labels.length} action placeholders`,
            );
            assert.deepEqual(
                await evaluate(`Array.from(document.querySelectorAll('${placeholderItems}'),
                    item => ({
                        label: item.firstElementChild.textContent.trim(),
                        hidden: getComputedStyle(item.firstElementChild).visibility === 'hidden',
                    }))`),
                labels.map(label => ({ label, hidden: true })),
            );
        };
        const click = async (selector, label = '') => {
            const clicked = await check(
                `(() => {
            const node = Array.from(document.querySelectorAll(${JSON.stringify(
                selector,
            )})).find(element =>
                element.getClientRects().length && (!${JSON.stringify(
                    label,
                )} || element.textContent.trim() === ${JSON.stringify(label)}));
            if (!node) return false;
            node.click();
            return true;
        })()`,
                `button or link ${label || selector}`,
            );

            assert.equal(clicked, true);
        };
        const key = async (name, code) => {
            const keyEvent = { key: name, code: name, windowsVirtualKeyCode: code };

            await send('Input.dispatchKeyEvent', {
                ...keyEvent,
                type: 'keyDown',
                text: name === 'Enter' ? '\r' : undefined,
            });
            await send('Input.dispatchKeyEvent', { ...keyEvent, type: 'keyUp' });
        };
        const tabTo = async selector => {
            await key('Tab', 9);
            await check(
                `document.activeElement.matches(${JSON.stringify(selector)})`,
                `Tab moves focus to ${selector}`,
            );
        };
        const expectDialog = async () => {
            await check(`Boolean(${visible(dialog)})`, 'visible Logout dialog');
            assert.equal(await evaluate('document.querySelectorAll("dialog").length'), 1);
            assert.equal(
                await evaluate(
                    'document.querySelector("dialog").closest("nav,[popover]") === null',
                ),
                true,
            );
        };
        const expectClosed = async trigger => {
            await check(
                '!document.querySelector("dialog:modal") && getComputedStyle(document.documentElement).overflow !== "hidden"',
                'dialog closes and releases scroll lock',
            );
            await check(
                `document.activeElement === ${visible(trigger)}`,
                'focus returns to the visible navigation control',
            );
        };
        const visitMessenger = async width => {
            signedIn = true;
            await resize(width);
            await send('Page.navigate', { url: `${origin}/messenger` });
            await check(
                `location.pathname === '/messenger' && Boolean(${visible(sidebar)})`,
                'authenticated navigation',
            );
        };
        const openMobileLogout = async () => {
            await click(moreButton);
            await click(`${menu} ${logoutButton}`);
            await expectDialog();
            assert.equal(
                await evaluate('document.querySelector(":popover-open") === null'),
                true,
            );
        };
        const confirmLogout = async (status = 204) => {
            signedIn = false;
            await respond(logoutRequest, status, status === 204 ? undefined : {});
            logoutRequest = undefined;
            await check(
                'location.pathname === "/sign-in" && !document.querySelector("dialog:modal")',
                'logout redirect without a leftover dialog',
            );
        };

        await t.test(
            'Language stays at the right edge across routes and session states',
            async () => {
                const held = Promise.withResolvers();

                currentUserReady = held.promise;
                meStatus = 401;

                const measure = state =>
                    measureWidths(async width => {
                        const layout = await evaluate(`(${measureHeader.toString()})()`);
                        const desktop = width >= 640;
                        const label = `${state} Header at ${width}px`;
                        const inset = layout.width - layout.right;
                        const expectedInset =
                            width < 768 ? 15 : Math.min(64, width * 0.05);

                        assert.equal(
                            layout.height,
                            60,
                            `${label}: ${JSON.stringify(layout)}`,
                        );
                        assert.ok(layout.width <= 1280, label);
                        assert.ok(Math.abs(inset - expectedInset) < 0.05, label);
                        assert.ok(
                            Math.abs(
                                layout.left -
                                    (width < 768 ? 15 : Math.min(60, width * 0.05)),
                            ) < 0.05,
                            label,
                        );
                        assert.equal(layout.overflow, false, label);
                        assert.equal(layout.languageRight, layout.right, label);
                        if (width === 1280)
                            assert.equal(layout.languageRight, layout.width - 64, label);
                        assert.deepEqual(
                            layout.language,
                            [desktop ? 163 : 44, 36],
                            label,
                        );
                        assert.equal(layout.pending, state === 'pending', label);
                        assert.equal(
                            layout.bellBeforeLanguage,
                            state === 'authenticated',
                            label,
                        );
                        assert.equal(
                            layout.moreBeforeLanguage,
                            state === 'authenticated' && width < 768,
                            label,
                        );

                        if (state === 'pending' || state === 'guest') {
                            const [signIn, signUp] = layout.buttons;

                            assert.deepEqual(
                                signIn.slice(1),
                                [desktop ? 100 : 54, 36],
                                label,
                            );
                            assert.deepEqual(
                                signUp.slice(1),
                                [desktop ? 100 : 66, 36],
                                label,
                            );
                            assert.equal(
                                signUp[0] - signIn[0] - signIn[1],
                                desktop ? 24 : 4,
                                label,
                            );
                            assert.equal(
                                layout.languageLeft - (signUp[0] + signUp[1]),
                                desktop ? 36 : 8,
                                label,
                            );
                            assert.deepEqual(
                                layout.labels,
                                state === 'guest' ? ['Sign in', 'Sign up'] : [],
                                label,
                            );
                        } else {
                            assert.deepEqual(layout.buttons, [], label);
                        }
                        if (width === 1280 || width === 320)
                            await screenshot(`header-${state}-${width}`, 60);

                        return layout;
                    });

                try {
                    // Measure at the requested CSS widths even when the document height changes.
                    await send('Emulation.setScrollbarsHidden', { hidden: true });
                    await resize(1280);
                    await send('Page.navigate', { url: origin });
                    await check(
                        `document.querySelector('header') &&
                            getComputedStyle(document.querySelector('header')).position === 'sticky' &&
                            Boolean(${visible('header [role="status"]')})`,
                        'pending Header',
                    );
                    const pending = await measure('pending');

                    held.resolve();
                    await check(
                        `Boolean(${visible('header a[href^="/sign-in"]')})`,
                        'guest Header',
                    );
                    const guest = await measure('guest');

                    guest.forEach((layout, index) => {
                        assert.equal(layout.right, pending[index].right);
                        assert.equal(layout.languageRight, pending[index].languageRight);
                        assert.deepEqual(layout.buttons, pending[index].buttons);
                    });

                    const authenticatedSession = Promise.withResolvers();

                    currentUserReady = authenticatedSession.promise;
                    meStatus = 200;
                    await resize(1280);
                    await send('Page.navigate', { url: origin });
                    try {
                        await check(
                            `Boolean(${visible('header [role="status"]')})`,
                            'pending Header before a successful /me',
                        );
                        assert.equal(
                            await evaluate(
                                `(${measureHeader.toString()})().languageRight`,
                            ),
                            pending[viewportWidths.indexOf(1280)].languageRight,
                        );
                    } finally {
                        authenticatedSession.resolve();
                    }
                    await check(
                        `Boolean(${visible(
                            'header [aria-label$="unread notifications"]',
                        )})`,
                        'authenticated Home Header',
                    );
                    const authenticated = await measure('authenticated');

                    authenticated.forEach((layout, index) =>
                        assert.equal(layout.languageRight, guest[index].languageRight),
                    );

                    await send('Page.navigate', { url: `${origin}/feed` });
                    await check(
                        `location.pathname === '/feed' && Boolean(${visible(
                            'header [aria-label$="unread notifications"]',
                        )})`,
                        'authenticated Feed Header',
                    );

                    meStatus = 401;
                    await send('Page.navigate', { url: `${origin}/sign-in` });
                    await check(
                        `location.pathname === '/sign-in' && Boolean(${visible(
                            languageButton,
                        )})`,
                        'Auth Header',
                    );
                    const auth = await measure('auth');

                    auth.forEach((layout, index) =>
                        assert.equal(layout.languageRight, guest[index].languageRight),
                    );
                } finally {
                    held.resolve();
                    meStatus = undefined;
                    await send('Emulation.setScrollbarsHidden', { hidden: false });
                }
            },
        );

        await t.test(
            'the mobile language list stays inside safe areas and returns keyboard focus',
            async () => {
                const safe = { left: 24, right: 24, top: 18 };

                await resize(320);
                await send('Emulation.setSafeAreaInsetsOverride', { insets: safe });
                const held = Promise.withResolvers();

                currentUserReady = held.promise;
                meStatus = 401;

                try {
                    await send('Page.navigate', { url: `${origin}/profile` });
                    await check(
                        `location.pathname === '/profile' && Boolean(${visible(
                            languageButton,
                        )})`,
                        'Profile redirect Header',
                    );
                    assert.ok(
                        await evaluate(`Boolean(${visible('header a[href="/"] img')})`),
                    );
                    await send('Page.navigate', { url: origin });
                    held.resolve();
                    await check(
                        `Boolean(${visible('header a[href^="/sign-in"]')})`,
                        'guest Header with safe areas',
                    );
                    await evaluate(`${visible('header a[href="/"]')}.focus()`);
                    await tabTo('header a[href^="/sign-in"]');
                    await tabTo('header a[href^="/sign-up"]');
                    await tabTo(languageButton);
                    await key('Enter', 13);
                    const option = `${languageButton} + div button`;

                    await check(
                        `Boolean(${visible(option)})`,
                        'visible language options',
                    );
                    const geometry = await evaluate(`(() => {
                    const list = ${visible(option)};
                    const header = list.closest('header');
                    const logo = header.querySelector('a[href="/"]').getBoundingClientRect();
                    const language = header.querySelector('${languageButton}').getBoundingClientRect();
                    const bounds = list.getBoundingClientRect();
                    const { clientWidth, scrollWidth } = document.documentElement;
                    return {
                        logoLeft: logo.left, logoTop: logo.top, languageRight: language.right,
                        listLeft: bounds.left, listRight: bounds.right, clientWidth, scrollWidth,
                    };
                })()`);

                    assert.ok(
                        geometry.logoLeft >= safe.left &&
                            geometry.logoTop >= safe.top &&
                            geometry.languageRight <= geometry.clientWidth - safe.right &&
                            geometry.listLeft >= safe.left &&
                            geometry.listRight <= geometry.clientWidth - safe.right &&
                            geometry.scrollWidth <= geometry.clientWidth,
                        JSON.stringify(geometry),
                    );
                    await screenshot('header-language-safe-areas-320', 184);
                    await tabTo(option);
                    await key('Escape', 27);
                    await check(
                        `document.activeElement === ${visible(
                            languageButton,
                        )} && !${visible(option)}`,
                        'Escape closes the list and returns focus',
                    );
                    await key('Enter', 13);
                    await key('Tab', 9);
                    await key('Tab', 9);
                    await key('Enter', 13);
                    await check(
                        `document.activeElement === ${visible(languageButton)} &&
                        document.activeElement.getAttribute('aria-label') === 'Language: Russian'`,
                        'selecting the second language returns focus',
                    );
                    await key('Tab', 9);
                    await check(
                        '!document.activeElement.closest("header")',
                        'Tab moves past the last Header control',
                    );
                } finally {
                    held.resolve();
                    meStatus = undefined;
                    await send('Emulation.setSafeAreaInsetsOverride', {
                        insets: { left: 0, right: 0, top: 0 },
                    });
                }
            },
        );

        await t.test(
            'desktop Logout restores focus on cancel and retains the API error redirect',
            async () => {
                await visitMessenger(1440);
                await click(`${sidebar} ${logoutButton}`);
                await expectDialog();
                await click(`${dialog} button`, 'No');
                await expectClosed(`${sidebar} ${logoutButton}`);
                await click(`${sidebar} ${logoutButton}`);
                await click(`${dialog} button`, 'Yes');
                await waitFor(() => logoutRequest, 'desktop Logout request');
                await confirmLogout(503);
            },
        );

        await t.test(
            'mobile and tablet share one dialog across both resize directions',
            async () => {
                await visitMessenger(390);
                await openMobileLogout();
                await resize(820);
                await expectDialog();
                await click(`${dialog} button`, 'No');
                await expectClosed(`${sidebar} ${logoutButton}`);

                await click(`${sidebar} ${logoutButton}`);
                await resize(390);
                await expectDialog();
                await key('Escape', 27);
                await expectClosed(moreButton);
                // Activate the focused control with a real key event to verify the page is interactive.
                await key('Enter', 13);
                await click(`${menu} a[href="/statistics"]`);
                await check(
                    'location.pathname === "/statistics"',
                    'navigation after closing the dialog',
                );
            },
        );

        await t.test(
            'confirmed Logout works on tablet and keeps the mobile request pending after resize',
            async () => {
                await visitMessenger(820);
                await click(`${sidebar} ${logoutButton}`);
                await click(`${dialog} button`, 'Yes');
                await waitFor(() => logoutRequest, 'tablet Logout request');
                await confirmLogout();

                await visitMessenger(390);
                await openMobileLogout();
                await click(`${dialog} button`, 'Yes');
                await waitFor(() => logoutRequest, 'mobile Logout request');
                await resize(820);
                await expectDialog();
                await check(
                    'document.querySelectorAll("dialog:modal button:disabled").length === 2',
                    'both confirmation actions remain disabled while Logout is pending',
                );
                await confirmLogout();
            },
        );

        await t.test(
            'mobile Popover restores focus on Escape and closes at md',
            async () => {
                await visitMessenger(767);
                await evaluate(`${visible('header a[href="/"]')}.focus()`);
                await tabTo(moreButton);
                await key('Enter', 13);
                await check(
                    'Boolean(document.querySelector(":popover-open"))',
                    'keyboard opens Popover',
                );
                await key('Tab', 9);
                assert.equal(
                    await evaluate('document.activeElement.getAttribute("href")'),
                    '/statistics',
                );
                await key('Escape', 27);
                await check(
                    `document.activeElement === ${visible(moreButton)}`,
                    'Escape returns focus to More navigation',
                );
                await tabTo(languageButton);

                await evaluate(`${visible(moreButton)}.focus()`);
                await key('Enter', 13);
                await key('Tab', 9);
                await resize(768);
                await check(
                    '!document.querySelector(":popover-open")',
                    'Popover state closes at md',
                );
                await check(
                    `document.activeElement === ${visible(
                        `${sidebar} a[aria-current="page"]`,
                    )}`,
                    'focus moves to the active Sidebar route',
                );
                await resize(767);
                await check(
                    `Boolean(${visible(
                        moreButton,
                    )}) && !document.querySelector(":popover-open")`,
                    'Popover stays closed on return to mobile',
                );
            },
        );

        await t.test(
            'My Profile Pending follows the visible navigation until the server responds',
            async () => {
                const profileLink = `${sidebar} a[href="/profile/${account.username}"]`;

                await visitMessenger(390);
                await click(profileLink);
                await check(
                    `Boolean(${visible(
                        `${profileLink}[aria-busy="true"][aria-current="page"]`,
                    )}) && Boolean(document.querySelector('main [aria-label="Loading profile"]'))`,
                    'active pending profile link and Main skeleton',
                );
                await resize(820);
                await check(
                    `Boolean(${visible(
                        `${profileLink}[aria-busy="true"]`,
                    )}) && Boolean(document.querySelector('main [aria-label="Loading profile"]'))`,
                    'profile spinner in the compact Sidebar',
                );
                await expectActionPlaceholders(['Profile Settings']);
                profileReady.resolve();
                await check(
                    `location.pathname === '/profile/${account.username}' && !document.querySelector('main [aria-label="Loading profile"]')`,
                    'pending state clears after profile navigation',
                );

                profileReady = Promise.withResolvers();

                try {
                    await visitMessenger(1440);
                    await click(profileLink);
                    await check(
                        `Boolean(${visible(
                            `${profileLink}[aria-busy="true"][aria-current="page"]`,
                        )})`,
                        'the desktop Sidebar marks My Profile as active and pending',
                    );
                    await expectActionPlaceholders(['Profile Settings']);
                } finally {
                    profileReady.resolve();
                }

                await loadedProfile(account.username);
            },
        );

        await t.test(
            'the intercepted post dialog wraps long captions, clears safe areas and restores focus',
            async () => {
                await resize(320);
                const postPath = `/post/${post.id}`;

                const tile = `main a[href="${postPath}"]`;

                await check(`Boolean(${visible(tile)})`, 'post tile in the profile');
                await evaluate(`${visible(tile)}.focus()`);
                await key('Enter', 13);
                const caption = `Array.from(document.querySelectorAll('dialog:modal p')).find(
                    paragraph => paragraph.textContent.includes(${JSON.stringify(
                        longCaption,
                    )})
                )`;

                await check(
                    `location.pathname === ${JSON.stringify(postPath)} &&
                        Boolean(document.querySelector('main a[href="${postPath}"]')) &&
                        Boolean(${caption})`,
                    'caption in the intercepted dialog over the profile',
                );

                const expectWrappedCaption = async () => {
                    const { clientWidth, scrollWidth, viewport } =
                        await evaluate(`(() => {
                        const paragraph = ${caption};
                        return {
                            clientWidth: paragraph.clientWidth,
                            scrollWidth: paragraph.scrollWidth,
                            viewport: window.innerWidth,
                        };
                    })()`);

                    assert.ok(
                        clientWidth > 0 && scrollWidth <= clientWidth,
                        `Caption at ${viewport}px has ${scrollWidth}px of content in a ${clientWidth}px box`,
                    );
                };

                await expectWrappedCaption();
                await resize(820, 430);
                await expectWrappedCaption();

                await send('Emulation.setSafeAreaInsetsOverride', {
                    insets: { left: 48, leftMax: 48 },
                });
                assert.ok(
                    await evaluate(
                        `document.querySelector('${dialog}').getBoundingClientRect().left >= 48`,
                    ),
                    'The dialog stays outside the left safe area in landscape',
                );
                await send('Emulation.setSafeAreaInsetsOverride', {
                    insets: { left: 0, leftMax: 0, right: 48, rightMax: 48 },
                });
                assert.ok(
                    await evaluate(`(() => {
                        const bounds = document.querySelector('${dialog}').getBoundingClientRect();
                        const button = document.querySelector('${dialog} button[aria-label="Close"]');
                        const close = button.getBoundingClientRect();
                        return bounds.right <= innerWidth - 48 && close.right <= innerWidth - 48 &&
                            button.contains(document.elementFromPoint(close.x + close.width / 2, close.y + close.height / 2));
                    })()`),
                    'The dialog and its clickable close button stay outside the right safe area',
                );
                await send('Emulation.setSafeAreaInsetsOverride', {
                    insets: { right: 0, rightMax: 0 },
                });

                await key('Escape', 27);
                await check(
                    `location.pathname === '/profile/${account.username}' &&
                        !document.querySelector('dialog:modal')`,
                    'Escape closes the resized post dialog and returns to the profile',
                );
                await check(
                    `document.activeElement === ${visible(tile)}`,
                    'Escape restores keyboard focus to the post tile',
                );
            },
        );

        await t.test(
            'a narrow post dialog scrolls under desktop viewport rules and keeps Close reachable',
            async () => {
                const comment = `${dialog} #comment-input-${post.id}`;
                const close = `${dialog} button[aria-label="Close"]`;

                try {
                    await resize(1440, 900);
                    await send('Page.navigate', { url: `${origin}/post/${post.id}` });
                    await check(`Boolean(${visible(comment)})`, 'post comment form');
                    assert.ok(
                        await evaluate(
                            `document.querySelector('${close}').getBoundingClientRect().bottom <=
                                document.querySelector('${dialog}').getBoundingClientRect().top`,
                        ),
                        'Close keeps its exterior position on desktop',
                    );

                    await resize(1100, 700);
                    await send('Emulation.setSafeAreaInsetsOverride', {
                        insets: { left: 48, leftMax: 48, right: 48, rightMax: 48 },
                    });
                    assert.ok(
                        await evaluate(
                            `document.querySelector('${close}').getBoundingClientRect().right <= innerWidth - 48`,
                        ),
                        'Close stays within the usable width when the side insets consume the desktop margin',
                    );

                    await resize(768, 700);
                    await send('Emulation.setSafeAreaInsetsOverride', {
                        insets: { left: 48, leftMax: 48, right: 0, rightMax: 0 },
                    });

                    const bounds = await evaluate(`(() => {
                        const modal = document.querySelector('${dialog}');
                        const viewer = modal.querySelector('section');
                        const { x, y, width, height } = modal.getBoundingClientRect();
                        return {
                            x, y, width, height,
                            viewerWidth: viewer.clientWidth,
                            commentBottom: document.querySelector('${comment}').getBoundingClientRect().bottom,
                        };
                    })()`);

                    assert.ok(bounds.viewerWidth < 720, 'the viewer uses one column');
                    assert.ok(
                        bounds.commentBottom > bounds.y + bounds.height,
                        'the comment field starts below the visible dialog',
                    );
                    await send('Input.dispatchMouseEvent', {
                        type: 'mouseWheel',
                        x: bounds.x + bounds.width / 2,
                        y: bounds.y + bounds.height / 2,
                        deltaX: 0,
                        deltaY: 1500,
                    });
                    await check(
                        `(() => {
                            const field = document.querySelector('${comment}');
                            const form = field.form.getBoundingClientRect();
                            const modal = field.closest('dialog').getBoundingClientRect();
                            const { x, y, width, height } = field.getBoundingClientRect();
                            return form.top >= modal.top && form.bottom <= modal.bottom &&
                                document.elementFromPoint(x + width / 2, y + height / 2) === field;
                        })()`,
                        'wheel scrolling makes the comment field reachable',
                    );

                    const button = await evaluate(`(() => {
                        const close = document.querySelector('${close}');
                        const { x, y, width, height } = close.getBoundingClientRect();
                        const center = { x: x + width / 2, y: y + height / 2 };
                        return close.contains(document.elementFromPoint(center.x, center.y)) ? center : null;
                    })()`);

                    assert.ok(button, 'Close stays clickable after scrolling');
                    await send('Input.dispatchMouseEvent', {
                        ...button,
                        type: 'mousePressed',
                        button: 'left',
                        clickCount: 1,
                    });
                    await send('Input.dispatchMouseEvent', {
                        ...button,
                        type: 'mouseReleased',
                        button: 'left',
                        clickCount: 1,
                    });
                    await check(
                        `location.pathname === '/profile/${account.username}' && !document.querySelector('${dialog}')`,
                        'Close dismisses the post dialog',
                    );
                } finally {
                    await send('Emulation.setSafeAreaInsetsOverride', {
                        insets: { left: 0, leftMax: 0, right: 0, rightMax: 0 },
                    });
                }
            },
        );

        await t.test('Feed carousel controls stay outside the post link', async () => {
            await resize(390);
            await send('Page.navigate', { url: `${origin}/feed` });
            const nextSlide = 'main article button[aria-label="Next slide"]';

            await check(`Boolean(${visible(nextSlide)})`, 'Feed carousel controls');
            assert.equal(
                await evaluate(
                    'document.querySelector("main article a[href^=\'/post/\'] button") === null',
                ),
                true,
            );
            await evaluate(`${visible(nextSlide)}.focus()`);
            await key('Enter', 13);
            await check(
                `location.pathname === '/feed' &&
                    document.activeElement === ${visible(nextSlide)} &&
                    Boolean(document.querySelector('main article img[alt="Ocean"]'))`,
                'the keyboard changes slides in place',
            );
        });

        await t.test(
            'the direct editor keeps its image footprint while loading',
            async () => {
                const sessionReady = Promise.withResolvers();

                currentUserReady = sessionReady.promise;
                const measure = selector =>
                    evaluate(`(() => {
                    const { width, height } = document.querySelector(${JSON.stringify(
                        selector,
                    )}).getBoundingClientRect();
                    return { width, height };
                })()`);
                const placeholder = 'main [aria-label="Loading post editor"] > div > div';
                let skeleton;

                try {
                    await resize(1440);
                    await send('Page.navigate', {
                        url: `${origin}/post/${post.id}/edit`,
                    });
                    await check(
                        `Boolean(${visible(placeholder)})`,
                        'editor image skeleton',
                    );
                    skeleton = await measure(placeholder);
                    assert.ok(skeleton.width > 0 && skeleton.height > 0);
                } finally {
                    sessionReady.resolve();
                }

                const image = 'main img[alt="Post"]';

                await check(`Boolean(${visible(image)})`, 'editor image');
                assert.deepEqual(await measure(image), skeleton);
            },
        );

        const openProfile = async username => {
            const path = `/profile/${username}`;

            await send('Page.navigate', { url: origin + path });
            await check(`location.pathname === ${JSON.stringify(path)}`, 'profile route');
        };

        const expectPublicLayout = () =>
            check(
                'Boolean(document.querySelector("[data-app-layout=public]"))',
                'guest layout',
            );

        await t.test(
            'an SSR profile stays visible without actions while /me is pending',
            async () => {
                const session = Promise.withResolvers();
                const username = 'qa-ssr-guest';
                const before = meRequests;

                currentUserReady = session.promise;
                meStatus = 204;

                try {
                    const html = await fetch(`${origin}/profile/${username}`).then(res =>
                        res.text(),
                    );

                    assert.ok(
                        html.includes(`>${username}</span></h1>`),
                        'the server renders the public heading',
                    );
                    await resize(390);
                    await openProfile(username);
                    await waitFor(() => meRequests > before, 'the held /me request');
                    await loadedProfile(username);
                    assert.equal(
                        await evaluate(`document.querySelector('${profileActions}')`),
                        null,
                    );
                    assert.equal(
                        await evaluate(`document.querySelector('${profileSkeleton}')`),
                        null,
                    );
                    session.resolve();
                    await expectPublicLayout();
                    assert.equal(
                        await evaluate(`document.querySelector('${profileActions}')`),
                        null,
                    );
                    assert.equal(meRequests - before, 1);
                } finally {
                    session.resolve();
                    meStatus = undefined;
                }
            },
        );

        const readProfileHeader = () =>
            evaluate(`(${measureProfileHeader.toString()})()`);
        const verifyProfileMeasurements = (loaded, pending) => {
            loaded.forEach((layout, index) => {
                const width = viewportWidths[index];

                assert.deepEqual(
                    layout,
                    pending[index],
                    `profile skeleton at ${width}px`,
                );
                assert.equal(layout.overflow, false, `profile overflow at ${width}px`);
                assert.equal(
                    layout.avatarSide,
                    layout.profileWidth >= 600,
                    `avatar at ${width}px`,
                );
                assert.equal(layout.statCount, 3);
                assert.equal(layout.statRows, 1);
                if (layout.actionsStacked !== null) {
                    assert.equal(
                        layout.actionsStacked,
                        layout.profileWidth < 800,
                        `actions at ${width}px`,
                    );
                }
            });
        };
        const measureProfile = (variant, state) =>
            measureWidths(async width => {
                const layout = await readProfileHeader();

                if (width === 1024 || width === 1280 || width === 320) {
                    await screenshot(
                        `profile-${variant}-${state}-${width}`,
                        width < 768 ? 590 : 380,
                    );
                }

                return layout;
            });
        const verifyMissingSession = async (status, compareLayout = false) => {
            const session = Promise.withResolvers();
            const pendingProfile = Promise.withResolvers();
            const before = meRequests;

            currentUserReady = session.promise;
            browserProfileReady = pendingProfile.promise;
            meStatus = status;

            try {
                await send('Emulation.setScrollbarsHidden', { hidden: compareLayout });
                await openProfile(visitorProfile);
                await waitFor(() => meRequests > before, 'the held /me request');
                await expectActionPlaceholders([]);
                session.resolve();
                await expectPublicLayout();
                await expectActionPlaceholders([]);
                await check(`document.fonts.status === 'loaded'`, 'guest profile fonts');
                const pending =
                    compareLayout && (await measureProfile('guest', 'pending'));

                pendingProfile.resolve();
                await loadedProfile(visitorProfile);
                assert.equal(
                    await evaluate(`document.querySelector('${profileActions}')`),
                    null,
                );
                if (pending) {
                    const loaded = await measureProfile('guest', 'loaded');

                    verifyProfileMeasurements(loaded, pending);
                }
                assert.equal(meRequests - before, 1);
            } finally {
                pendingProfile.resolve();
                session.resolve();
                meStatus = undefined;
                await send('Emulation.setScrollbarsHidden', { hidden: false });
            }
        };

        await t.test(
            'the guest skeleton matches the loaded profile after /me returns 401',
            () => verifyMissingSession(401, true),
        );

        await t.test(
            'a delayed profile stays neutral after /me returns 503 without cache',
            () => verifyMissingSession(503),
        );

        const verifyAuthenticatedProfile = async (username, actions, variant) => {
            const pendingProfile = Promise.withResolvers();
            const before = meRequests;

            browserProfileReady = pendingProfile.promise;

            try {
                await send('Emulation.setScrollbarsHidden', { hidden: true });
                await openProfile(username);
                await expectActionPlaceholders(actions);
                await check(`document.fonts.status === 'loaded'`, 'profile fonts');
                const pending = await measureProfile(variant, 'pending');

                pendingProfile.resolve();
                await loadedProfile(username);
                const loaded = await measureProfile(variant, 'loaded');

                verifyProfileMeasurements(loaded, pending);
                const fullSidebar = loaded[viewportWidths.indexOf(1024)];

                assert.equal(
                    fullSidebar.main,
                    729 - fullSidebar.gutter,
                    'Main at the full Sidebar breakpoint',
                );
                assert.ok(fullSidebar.avatarSide);
                assert.ok(fullSidebar.actionsStacked);
                assert.ok(
                    await evaluate(`(${measureHeader.toString()})().bellBeforeLanguage`),
                    'profile Header places notifications before Language',
                );
                assert.deepEqual(
                    await evaluate(`Array.from(document.querySelector('${profileActions}').children,
                        action => action.textContent.trim())`),
                    actions,
                );
                assert.equal(meRequests - before, 1);
            } finally {
                pendingProfile.resolve();
                await send('Emulation.setScrollbarsHidden', { hidden: false });
            }
        };

        await t.test(
            'the owner skeleton matches Profile Settings across all viewport widths',
            () => verifyAuthenticatedProfile(ownerAlias, ['Profile Settings'], 'owner'),
        );

        await t.test(
            'the visitor skeleton matches both profile actions across all viewport widths',
            () =>
                verifyAuthenticatedProfile(
                    visitorProfile,
                    ['Follow', 'Send Message'],
                    'visitor',
                ),
        );

        await t.test(
            'the long visitor name fits at 125% and 150% effective zoom',
            async () => {
                await openProfile(longProfile);
                await loadedProfile(longProfile);
                await check(
                    `Boolean(${visible(profileActions)})`,
                    'visitor profile actions',
                );

                // Model browser zoom by combining the effective CSS viewport and pixel density.
                const verifyZoom = async scalePercent => {
                    const scale = scalePercent / 100;

                    await resize(
                        Math.round(1366 / scale),
                        Math.round(850 / scale),
                        scale,
                    );
                    const layout = await readProfileHeader();

                    assert.equal(layout.overflow, false, `overflow at ${scalePercent}%`);
                    assert.ok(layout.avatarSide, `avatar position at ${scalePercent}%`);
                    assert.ok(
                        await evaluate(
                            "document.querySelector('main h1').clientHeight > 36",
                        ),
                        `the long username wraps at ${scalePercent}%`,
                    );
                    assert.equal(layout.actionSizes.length, 2);
                    assert.equal(layout.statRows, 1);
                    await screenshot(`profile-long-visitor-${scalePercent}percent`, 430);
                };

                await verifyZoom(125);
                await verifyZoom(150);
            },
        );

        await t.test(
            'a cached session retains visitor placeholders after a /me refetch fails',
            async () => {
                const pendingProfile = Promise.withResolvers();

                browserProfileReady = pendingProfile.promise;

                try {
                    await resize(820);
                    await send('Page.navigate', { url: `${origin}/feed` });
                    await check(
                        `location.pathname === '/feed' && Boolean(${visible(sidebar)})`,
                        'authenticated Feed with a cached user',
                    );
                    const before = meResponses;

                    meStatus = 503;
                    await evaluate(`(() => {
                    window.profileTestDateNow = Date.now;
                    Date.now = () => window.profileTestDateNow() + 120_000;
                    window.dispatchEvent(new Event('visibilitychange'));
                })()`);
                    await waitFor(() => meResponses > before, 'failed /me refetch');
                    await evaluate('Date.now = window.profileTestDateNow');
                    await click(`main a[href="/profile/${visitorProfile}"]`);
                    await expectActionPlaceholders(['Follow', 'Send Message']);
                    pendingProfile.resolve();
                    await loadedProfile(visitorProfile);
                    assert.ok(await evaluate(`Boolean(${visible(sidebar)})`));
                } finally {
                    pendingProfile.resolve();
                    meStatus = undefined;
                }
            },
        );

        await t.test('Business badge', async t => {
            const badge = 'main h1 svg[role="img"][aria-label="Business account"]';
            const expectBadge = async expected => {
                assert.equal(
                    await evaluate("document.querySelectorAll('main h1 svg').length"),
                    expected ? 1 : 0,
                );
                if (expected) assert.ok(await evaluate(`Boolean(${visible(badge)})`));
            };

            t.after(() => {
                meStatus = undefined;
                profileOverrides.clear();
            });

            const checkPublicProfile = async (username, fields, expected) => {
                profileOverrides.set(username, fields);
                meStatus = 204;
                const response = await fetch(`${origin}/profile/${username}`);
                const html = await response.text();
                // Check the rendered heading, excluding serialized hydration data.
                const heading = html.match(/<h1\b[^>]*>[\s\S]*?<\/h1>/)?.[0];

                assert.ok(response.ok && heading?.includes(`>${username}</span>`));
                assert.equal(heading.includes('<svg'), expected);
                if (expected)
                    assert.match(heading, /<svg\b[^>]*aria-label="Business account"/);

                await openProfile(username);
                await loadedProfile(username);
                await check(
                    `Boolean(${visible('header a[href^="/sign-in"]')})`,
                    'guest session',
                );
                await expectPublicLayout();
                assert.equal(
                    await evaluate(`document.querySelector('${profileActions}')`),
                    null,
                );
                await expectBadge(expected);
            };

            await resize(1280);
            await t.test('guest sees business in server HTML and after hydration', () =>
                checkPublicProfile('paid-user', { accountType: 'business' }, true),
            );
            await t.test('personal has no badge in server HTML or after hydration', () =>
                checkPublicProfile('personal-user', { accountType: 'personal' }, false),
            );
            await t.test('missing accountType', () =>
                checkPublicProfile('legacy-user', {}, false),
            );
            await t.test('null accountType', () =>
                checkPublicProfile('null-user', { accountType: null }, false),
            );
            await t.test('unknown accountType', () =>
                checkPublicProfile('unknown-user', { accountType: 'PREMIUM' }, false),
            );

            meStatus = 200;
            await t.test(
                'owner keeps the badge on reload and follows profile updates',
                async () => {
                    const { username } = account;
                    const ownerAction = `${profileActions} a[href="/profile/settings"]`;

                    profileOverrides.set(username, { accountType: 'business' });
                    await openProfile(username);
                    await loadedProfile(username);
                    await check(`Boolean(${visible(ownerAction)})`, 'owner settings');
                    await expectBadge(true);
                    const before = meRequests;

                    await send('Page.reload', { ignoreCache: true });
                    await waitFor(
                        () => meRequests > before,
                        'new session request on reload',
                    );
                    await loadedProfile(username);
                    await check(`Boolean(${visible(ownerAction)})`, 'owner after reload');
                    await expectBadge(true);

                    // Age the query before each focus event. The description proves
                    // the fresh response was rendered even if accountType is unchanged.
                    const refresh = async (accountType, description, expected) => {
                        profileOverrides.set(username, { accountType, description });
                        await evaluate(`(() => {
                            const now = Date.now;
                            Date.now = () => now() + 120_000;
                            window.dispatchEvent(new Event('visibilitychange'));
                        })()`);
                        await check(
                            `document.querySelector('main')?.innerText.includes(${JSON.stringify(
                                description,
                            )})`,
                            description,
                        );
                        await expectBadge(expected);
                    };

                    await evaluate('window.profileTestDateNow = Date.now');
                    try {
                        await refresh('business', 'Cancelled with paid access', true);
                        await refresh('personal', 'Access expired', false);
                        await refresh('business', 'Access restored', true);
                    } finally {
                        await evaluate('Date.now = window.profileTestDateNow');
                    }
                },
            );

            await t.test(
                'visitor sees an accessible 24px badge beside a long mobile username',
                async () => {
                    const username = 'long_business_username'.repeat(3);

                    profileOverrides.set(username, { accountType: 'business' });
                    await resize(320);
                    await openProfile(username);
                    await loadedProfile(username);
                    await check(
                        `document.querySelector('${profileActions}')?.textContent.includes('Follow')`,
                        'visitor actions',
                    );
                    await check("document.fonts.status === 'loaded'", 'mobile fonts');
                    await expectBadge(true);
                    const { nodes } = await send('Accessibility.getFullAXTree');

                    assert.ok(
                        nodes.some(
                            node =>
                                !node.ignored &&
                                node.role.value === 'image' &&
                                node.name?.value === 'Business account',
                        ),
                        'Chromium exposes the Business account image',
                    );
                    const icon = await evaluate(`(() => {
                        const svg = document.querySelector('${badge}');
                        const box = svg.getBoundingClientRect();
                        const name = svg.previousElementSibling.getBoundingClientRect();
                        return {
                            viewBox: svg.getAttribute('viewBox'),
                            width: box.width,
                            height: box.height,
                            besideName: name.right <= box.left &&
                                box.top >= name.top && box.bottom <= name.bottom,
                            inViewport: box.right <= innerWidth && box.left >= 0,
                        };
                    })()`);

                    assert.deepEqual(icon, {
                        viewBox: '0 0 24 24',
                        width: 24,
                        height: 24,
                        besideName: true,
                        inViewport: true,
                    });
                    assert.equal((await readProfileHeader()).overflow, false);
                    await screenshot('profile-business-visitor-320', 650);
                },
            );
        });
    },
);
