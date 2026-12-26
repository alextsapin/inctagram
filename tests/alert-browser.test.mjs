import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { test } from 'node:test';

import * as sass from 'sass';

import { sassOptions } from './load-shared-ui.mjs';
import { runNavigationInChromium, waitFor } from './run-navigation-in-chromium.mjs';

const chromium = process.env.LAYOUT_CHROMIUM_PATH;
const images = process.env.ALERT_SCREENSHOT_DIR;
const widths = [1920, 1440, 1280, 1024, 768, 640, 375, 320];
const profile = {
    userId: 'qa-1',
    username: 'tester',
    email: 'tester@example.test',
    firstName: 'John',
    lastName: 'Smith',
    dateOfBirth: null,
    aboutMe: null,
    country: null,
    city: null,
    avatar: null,
};
const alertSelector = '[role=alert]:has([aria-label="Dismiss alert"])';
const notice = `document.querySelector('${alertSelector}')`;
const close = `${notice}.querySelector('button')`;
const dialog = 'document.querySelector("dialog:modal")';

const listen = async server => {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');

    return server.address().port;
};

const luminance = color => {
    const [r, g, b] = color.match(/\d+/g).map(value => {
        const channel = Number(value) / 255;

        return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    });

    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

const contrast = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

// Run in the production page. Hit testing also detects clipping by the dialog.
const measure = selector => {
    const node = document.querySelector(selector);
    const rect = node.getBoundingClientRect();
    const header = document.querySelector('header > div');
    const body = getComputedStyle(document.body);
    const logo = header.querySelector('img').getBoundingClientRect();
    const container = node.parentElement;
    const button = node.querySelector('button');
    const message = node.querySelector('span');
    const label = node.querySelector('strong');
    const logout = document.querySelector(
        'nav[aria-label="Main navigation"] button[aria-haspopup="dialog"]',
    );
    const nav = [...document.querySelectorAll('nav')].find(
        item => item.offsetHeight && getComputedStyle(item).position === 'fixed',
    );
    const hit = el => {
        const box = el.getBoundingClientRect();

        return el.contains(
            document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2),
        );
    };

    return {
        left: rect.left,
        right: rect.right,
        top: rect.top,
        bottom: rect.bottom,
        start: header.getBoundingClientRect().left,
        mobileStart: logo.left,
        end:
            header.getBoundingClientRect().right -
            parseFloat(getComputedStyle(header.firstElementChild).paddingRight),
        width: container.offsetWidth,
        viewport:
            document.body.clientWidth -
            parseFloat(body.paddingLeft) -
            parseFloat(body.paddingRight),
        position: getComputedStyle(container).position,
        navTop: nav?.getBoundingClientRect().top,
        logoutRight: logout?.getBoundingClientRect().right,
        visible: hit(button) && hit(message) && hit(label),
        aligned: [label, button, button.querySelector('svg')].every(el => {
            const box = el.getBoundingClientRect();

            return (
                box.top === message.getBoundingClientRect().top &&
                box.height === parseFloat(getComputedStyle(message).lineHeight)
            );
        }),
        fits:
            document.documentElement.scrollWidth <=
                document.documentElement.clientWidth &&
            message.scrollWidth <= message.clientWidth + 1,
        lines: message.scrollHeight / parseFloat(getComputedStyle(message).lineHeight),
        background: getComputedStyle(node).backgroundColor,
        border: getComputedStyle(node).borderColor,
        text: getComputedStyle(message).color,
        button: getComputedStyle(button).color,
    };
};

test(
    'Alert in the production app',
    { skip: !chromium && 'set LAYOUT_CHROMIUM_PATH' },
    async t => {
        const backend = createServer((req, res) => res.writeHead(503).end('{}'));
        const backendPort = await listen(backend);

        t.after(() => backend.close());
        const probe = createServer();
        const port = await listen(probe);

        await new Promise(resolve => {
            probe.close(resolve);
        });
        const origin = `http://127.0.0.1:${port}`;

        execFileSync(process.execPath, ['scripts/prepare-standalone.mjs']);
        const app = spawn(process.execPath, ['.next/standalone/server.js'], {
            env: {
                ...process.env,
                HOSTNAME: '127.0.0.1',
                PORT: String(port),
                SERVER_API_URL: `http://127.0.0.1:${backendPort}`,
            },
            stdio: 'ignore',
            windowsHide: true,
        });

        t.after(() => app.kill());
        await waitFor(
            () =>
                fetch(`${origin}/messenger`)
                    .then(r => r.ok)
                    .catch(() => false),
            'Next.js',
        );
        const { send, evaluate, on } = await runNavigationInChromium(t, chromium);
        let signedIn = false;

        on('Fetch.requestPaused', ({ requestId, request }) => {
            const { pathname } = new URL(request.url);
            let responseCode = 200;

            if (pathname.includes('/auth/') && !signedIn) responseCode = 401;
            if (pathname.includes('/post/') || request.method === 'PUT')
                responseCode = 503;
            if (request.method === 'OPTIONS') responseCode = 204;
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
                    {
                        name: 'Access-Control-Allow-Methods',
                        value: 'GET, POST, PUT, OPTIONS',
                    },
                ],
                body:
                    responseCode === 204
                        ? undefined
                        : Buffer.from(
                              JSON.stringify(responseCode === 200 ? profile : {}),
                          ).toString('base64'),
            });
        });
        await send('Fetch.enable', {
            patterns: [{ urlPattern: '*/api/v1/*' }, { urlPattern: '*ipify.org*' }],
        });
        const check = (expression, label) => waitFor(() => evaluate(expression), label);
        const resize = width =>
            send('Emulation.setDeviceMetricsOverride', {
                width,
                height: 850,
                deviceScaleFactor: 1,
                mobile: false,
            });
        const screenshot = async name => {
            if (!images) return;
            await mkdir(images, { recursive: true });
            const { data } = await send('Page.captureScreenshot');

            await writeFile(join(images, `${name}.png`), Buffer.from(data, 'base64'));
        };
        const read = () => evaluate(`(${measure})('${alertSelector}')`);
        const geometry = async (width, safe = 0) => {
            const m = await read();

            assert.equal(m.position, 'fixed');
            assert.equal(m.width, Math.min(1280, m.viewport));
            assert.equal(m.left, width >= 768 ? m.start + 173 : m.mobileStart);
            assert.ok(m.aligned, JSON.stringify(m));
            assert.ok(
                m.right <= m.end + 1 && m.top >= 0 && m.fits && m.visible,
                JSON.stringify(m),
            );
            if (signedIn && width < 768) {
                assert.equal(m.navTop, 850 - 60 - safe);
                assert.equal(m.bottom, m.navTop - 24);
            } else {
                assert.equal(m.bottom, 850 - safe - 24);
                if (signedIn) {
                    assert.ok(
                        m.logoutRight > 0 && m.logoutRight <= m.left,
                        JSON.stringify(m),
                    );
                }
            }

            return m;
        };
        const click = async expr => {
            await check(`!!(${expr}) && !(${expr}).disabled`, expr);
            await evaluate(`(${expr}).click()`);
        };
        const pointer = async expr => {
            const point = await evaluate(
                `(()=>{const r=(${expr}).getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`,
            );

            await send('Input.dispatchMouseEvent', {
                type: 'mousePressed',
                button: 'left',
                clickCount: 1,
                ...point,
            });
            await send('Input.dispatchMouseEvent', {
                type: 'mouseReleased',
                button: 'left',
                clickCount: 1,
                ...point,
            });
        };
        const save = async () => {
            await click('document.querySelector("form button[type=submit]")');
            await check(`${notice}?.textContent.includes('Success!')`, 'saved settings');
        };
        const { css } = sass.compileString(
            '@use "@/shared/styles/vars" as *; .sample {color:$color-danger-900}',
            sassOptions,
        );
        const danger = css.match(/color: ([^;]+)/)[1];
        const expected = await evaluate(
            `(()=>{const el=document.createElement('div');el.style.color='${danger}';return el.style.color})()`,
        );
        const checkErrorColors = m => {
            assert.equal(m.background, expected);
            assert.equal(m.border, 'rgb(204, 20, 57)');
            assert.equal(m.text, 'rgb(255, 255, 255)');
            assert.equal(m.button, m.text);
            assert.ok(contrast(luminance(m.text), luminance(m.background)) >= 4.5);
        };

        const errors = async (group, authenticated) => {
            signedIn = authenticated;
            const mode = signedIn ? 'private' : 'public';

            await send('Page.navigate', { url: `${origin}/post/error-${mode}` });
            await check(
                `!!${notice} && !!document.querySelector('[data-app-layout="${mode}"]')`,
                'post error',
            );
            await evaluate('document.querySelector("main").style.minHeight="200vh"');
            const original = await evaluate(
                `${notice}.querySelector('span').textContent`,
            );

            await widths.reduce(async (previous, width) => {
                await previous;
                await group.test(`${mode} error at ${width}px`, async () => {
                    await resize(width);
                    await evaluate('window.scrollTo(0,0)');
                    const m = await geometry(width);

                    checkErrorColors(m);
                    await screenshot(`${mode}-error-${width}`);
                    await evaluate('window.scrollTo(0,300)');
                    await check('scrollY===300', 'scroll');
                    assert.deepEqual(await geometry(width), m);
                    await evaluate(
                        `${notice}.querySelector('span').textContent='First line\\nSecond line\\n'+'unbroken'.repeat(45)`,
                    );
                    const long = await geometry(width);

                    assert.ok(long.lines >= 3);
                    assert.equal(
                        await evaluate(
                            `getComputedStyle(${notice}.querySelector('span')).whiteSpace`,
                        ),
                        'pre-line',
                    );
                    if (width === 320) await screenshot(`${mode}-long`);
                    await evaluate(
                        `${notice}.querySelector('span').textContent=${JSON.stringify(
                            original,
                        )}`,
                    );
                });
            }, Promise.resolve());
            await send('Emulation.setSafeAreaInsetsOverride', {
                insets: { top: 20, bottom: 34, left: 12, right: 8 },
            });
            try {
                await evaluate(
                    `${notice}.querySelector('span').textContent='Long message\\n'.repeat(100)`,
                );
                const tall = await geometry(320, 34);

                assert.equal(tall.top, 20);
                const message = `${notice}.querySelector('span')`;

                await evaluate(`${message}.scrollTop = 100`);
                assert.equal(await evaluate(`${message}.scrollTop`), 100);
            } finally {
                await evaluate(
                    `${notice}.querySelector('span').textContent=${JSON.stringify(
                        original,
                    )}`,
                );
                await send('Emulation.setSafeAreaInsetsOverride', {
                    insets: { top: 0, bottom: 0, left: 0, right: 0 },
                });
            }
            await pointer(close);
            await check(
                `!${notice} && !location.pathname.startsWith('/post/')`,
                'dismiss error',
            );
        };

        await t.test('guest', group => errors(group, false));
        await t.test('signed in', group => errors(group, true));
        await resize(1440);
        await send('Page.navigate', { url: `${origin}/profile/settings` });
        await check('!!document.querySelector("#firstName")', 'profile');
        await t.test(
            'success colors, click-through and three-second timeout',
            async () => {
                await save();
                const start = Date.now();
                const m = await geometry(1440);

                assert.equal(m.background, 'rgb(10, 102, 56)');
                assert.equal(m.border, 'rgb(20, 204, 112)');
                assert.equal(m.text, 'rgb(255, 255, 255)');
                assert.equal(m.button, m.text);
                await evaluate(
                    `(()=>{const button=document.createElement('button');button.id='probe';button.style.cssText='position:fixed;z-index:499;right:200px;bottom:35px;width:32px;height:32px';button.onclick=()=>button.remove();document.body.append(button)})()`,
                );
                await pointer('document.querySelector("#probe")');
                await check(
                    '!document.querySelector("#probe")',
                    'click through empty area',
                );
                await screenshot('success');
                await check(`!${notice}`, 'auto close');
                const elapsed = Date.now() - start;

                assert.ok(elapsed >= 2850 && elapsed < 3500, String(elapsed));
            },
        );
        await t.test('dialog opens and closes without a route change', async () => {
            await save();
            const openPhoto = () =>
                click(
                    `[...document.querySelectorAll("button")].find(b=>b.textContent==="Select Profile Photo")`,
                );
            const inside = `!!document.querySelector('dialog:modal ${alertSelector}')`;

            await openPhoto();
            await check(inside, 'alert in dialog');
            await widths.reduce(async (previous, width) => {
                await previous;
                await resize(width);
                await geometry(width);
                if (width === 1440) await screenshot('dialog-desktop');
                if (width === 375) await screenshot('dialog-mobile');
            }, Promise.resolve());
            await resize(375);
            await click(`${dialog}.querySelector('[aria-label="Close"]')`);
            await check(
                `!${dialog} && !!document.querySelector('body > div > ${alertSelector}')`,
                'returned to body',
            );
            await geometry(375);
            await openPhoto();
            await check(inside, 'alert in reopened dialog');
            await pointer(close);
            await check(`!${notice} && !!${dialog}`, 'dismiss without closing dialog');
            await click(`${dialog}.querySelector('[aria-label="Close"]')`);
        });
        await t.test(
            'success survives client navigation and supports keyboard dismissal',
            async () => {
                await resize(1440);
                await save();
                await click('document.querySelector(\'nav a[href="/feed"]\')');
                await check(
                    `location.pathname==='/feed' && !!${notice}`,
                    'success on feed',
                );
                await geometry(1440);
                const key = async (name, code) => {
                    const event = { key: name, code: name, windowsVirtualKeyCode: code };

                    await send('Input.dispatchKeyEvent', {
                        ...event,
                        type: 'keyDown',
                        text: name === 'Enter' ? '\r' : undefined,
                    });
                    await send('Input.dispatchKeyEvent', { ...event, type: 'keyUp' });
                };

                await evaluate(
                    `(()=>{const before=document.createElement('button');${notice}.parentElement.before(before);before.focus();})()`,
                );
                await key('Tab', 9);
                assert.ok(
                    await evaluate(
                        `document.activeElement===${close} && ${close}.matches(':focus-visible')`,
                    ),
                );
                await key('Enter', 13);
                await check(`!${notice}`, 'keyboard dismissal');
            },
        );
        await t.test(
            'form errors use the same positioning and colors as page errors',
            async () => {
                await send('Page.navigate', { url: `${origin}/profile/settings` });
                await check('!!document.querySelector("#firstName")', 'profile');
                await evaluate('document.querySelector("#firstName").focus()');
                await send('Input.insertText', { text: 'A' });
                await click('document.querySelector("form button[type=submit]")');
                await check(
                    `!!document.querySelector('form ${alertSelector}')`,
                    'form error',
                );
                await widths.reduce(async (previous, width) => {
                    await previous;
                    await resize(width);
                    checkErrorColors(await geometry(width));
                }, Promise.resolve());
                await pointer(close);
                await check(`!${notice}`, 'form error dismissal');
            },
        );
    },
);
