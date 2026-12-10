import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { test } from 'node:test';

import { runNavigationInChromium, waitFor } from './run-navigation-in-chromium.mjs';

const chromium = process.env.LAYOUT_CHROMIUM_PATH;
const account = { userId: 'qa-1', username: 'qa-user', email: 'qa@example.com' };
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

const listen = async server => {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');

    return server.address().port;
};

test(
    'responsive navigation in the production React app',
    { skip: !chromium && 'set LAYOUT_CHROMIUM_PATH to run' },
    async t => {
        const profileReady = Promise.withResolvers();
        const backend = createServer(async (request, response) => {
            const { pathname } = new URL(request.url, 'http://localhost');

            response.setHeader('Content-Type', 'application/json');

            if (pathname.endsWith('/profile')) {
                await profileReady.promise;
                response.end(
                    JSON.stringify({
                        uid: account.userId,
                        username: account.username,
                        avatar: null,
                        subscriptions: [],
                        followers: 0,
                        publications: 1,
                        description: null,
                    }),
                );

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

            if (request.method === 'POST' && pathname.endsWith('/logout')) {
                logoutRequest = requestId;

                return;
            }

            const authenticated = signedIn && pathname.endsWith('/me');
            const ready = authenticated ? currentUserReady : Promise.resolve();
            const response =
                request.method === 'OPTIONS'
                    ? respond(requestId, 204)
                    : ready.then(() =>
                          respond(
                              requestId,
                              authenticated ? 200 : 401,
                              authenticated ? account : {},
                          ),
                      );

            response.catch(error => {
                interceptionError = error;
            });
        });
        await send('Fetch.enable', { patterns: [{ urlPattern: '*/api/v1/auth/*' }] });

        const resize = (width, height = 850) =>
            send('Emulation.setDeviceMetricsOverride', {
                width,
                height,
                deviceScaleFactor: 1,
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
                await evaluate(`${visible(moreButton)}.focus()`);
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
                profileReady.resolve();
                await check(
                    `location.pathname === '/profile/${account.username}' && !document.querySelector('main [aria-label="Loading profile"]')`,
                    'pending state clears after profile navigation',
                );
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
    },
);
