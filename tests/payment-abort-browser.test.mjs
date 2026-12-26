import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { once } from 'node:events';
import { cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';

import {
    methods,
    pending,
    snapshot,
    billingFixture,
    key as contextKey,
} from './fixtures/billing.mjs';
import { runNavigationInChromium, waitFor } from './run-navigation-in-chromium.mjs';

const exec = promisify(execFile);
const browser = process.env.LAYOUT_CHROMIUM_PATH;
const next = resolve('node_modules/next/dist/bin/next');
const settings = '/profile/settings';
const accountSettings = `${settings}?part=account`;
const account = {
    userId: 'payment-test',
    username: 'billing',
    email: 'billing@example.test',
};
const stripe = 'button[aria-label="Pay with Stripe"]';
const textIn = (selector, value) =>
    `document.querySelector(${JSON.stringify(
        selector,
    )})?.textContent.includes(${JSON.stringify(value)})`;

async function startApp(t, args, path, cwd = process.cwd()) {
    const probe = createServer();

    probe.listen(0, '127.0.0.1');
    await once(probe, 'listening');
    const { port } = probe.address();

    await new Promise(resolveClose => {
        probe.close(resolveClose);
    });

    const origin = `http://127.0.0.1:${port}`;
    const app = spawn(process.execPath, args, {
        cwd,
        env: {
            ...process.env,
            NODE_ENV: 'production',
            HOSTNAME: '127.0.0.1',
            PORT: String(port),
        },
        stdio: ['ignore', 'ignore', 'pipe'],
        windowsHide: true,
    });
    let stderr = '';

    app.stderr.setEncoding('utf8').on('data', chunk => {
        stderr += chunk;
    });
    t.after(async () => {
        if (app.exitCode !== null || app.signalCode !== null) return;
        const closed = once(app, 'close');

        app.kill();
        await closed;
    });
    await waitFor(() => {
        assert.equal(app.exitCode, null, stderr);

        return fetch(`${origin}${path}`)
            .then(response => response.ok)
            .catch(() => false);
    }, `production server for ${path}`);

    return origin;
}

async function buildFixture(t, stripeOrigin = 'https://checkout.example') {
    // Stage a separate Next.js app under the ignored build directory. The real app
    // never compiles or serves the test page, even when running locally.
    const root = resolve('.next');
    const fixture = await mkdtemp(join(root, 'payment-fixture-'));
    const route = join(fixture, 'app', 'profile', 'settings');

    t.after(async () => {
        assert.equal(dirname(resolve(fixture)), root);
        await rm(fixture, {
            recursive: true,
            force: true,
            maxRetries: 6,
            retryDelay: 100,
        });
    });
    await mkdir(route, { recursive: true });
    await Promise.all([
        mkdir(join(fixture, 'pages')),
        ...['src', 'public', 'package.json', 'tsconfig.json'].map(file =>
            cp(file, join(fixture, file), { recursive: true }),
        ),
        ...['layout.tsx', 'globals.scss', '@modal/default.tsx', 'sign-in/page.tsx'].map(
            file => cp(join('app', file), join(fixture, 'app', file)),
        ),
        cp('tests/fixtures/payment-page.tsx', join(route, 'page.tsx')),
        writeFile(
            join(fixture, 'next.config.mjs'),
            'export default { reactCompiler: true };\n',
        ),
    ]);
    await exec(process.execPath, [next, 'build'], {
        cwd: fixture,
        windowsHide: true,
        env: {
            ...process.env,
            NEXT_PUBLIC_STRIPE_CHECKOUT_ORIGIN: stripeOrigin,
            NEXT_PUBLIC_YOOKASSA_CHECKOUT_ORIGIN: '',
        },
    });

    return fixture;
}

test(
    'production pages and checkout work without AbortSignal.any',
    {
        skip: !browser && 'set LAYOUT_CHROMIUM_PATH',
    },
    async t => {
        if (!process.env.PAYMENT_TEST_SERVER)
            await exec(process.execPath, ['scripts/prepare-standalone.mjs']);
        const origin = await startApp(
            t,
            [process.env.PAYMENT_TEST_SERVER ?? '.next/standalone/server.js'],
            '/sign-in',
        );
        const { send, evaluate, on } = await runNavigationInChromium(t, browser);
        const errors = [];
        const { handle, state, reset } = billingFixture(send, origin);
        let user = null;
        let meReads = 0;
        let logoutCount = 0;

        on('Runtime.exceptionThrown', ({ exceptionDetails }) => {
            errors.push(exceptionDetails.exception?.description ?? exceptionDetails.text);
        });
        on('Runtime.consoleAPICalled', ({ type, args }) => {
            if (type === 'error')
                errors.push(args.map(arg => arg.description ?? arg.value).join(' '));
        });
        on('Fetch.requestPaused', ({ requestId, request }) => {
            const isMe = request.url.endsWith('/auth/me');

            if (isMe && request.method !== 'OPTIONS') meReads += 1;
            if (handle({ requestId, request }, user)) return;
            if (request.method === 'POST' && request.url.endsWith('/auth/logout')) {
                logoutCount += 1;
                user = null;
            }
            send('Fetch.fulfillRequest', {
                requestId,
                responseCode: 200,
                responseHeaders: [
                    { name: 'Content-Type', value: 'application/json' },
                    {
                        name: 'Access-Control-Allow-Origin',
                        value: request.headers.Origin ?? origin,
                    },
                    { name: 'Access-Control-Allow-Credentials', value: 'true' },
                    {
                        name: 'Access-Control-Allow-Headers',
                        value: 'Content-Type, Authorization, X-Client-IP',
                    },
                    { name: 'Access-Control-Allow-Methods', value: 'GET, POST, OPTIONS' },
                ],
                body: Buffer.from(JSON.stringify(isMe ? user : {})).toString('base64'),
            });
        });
        await send('Runtime.enable');
        await send('Fetch.enable', { patterns: [{ urlPattern: '*/api/v1/*' }] });
        await send('Page.enable');
        await send('Page.addScriptToEvaluateOnNewDocument', {
            source: 'delete AbortSignal.any;',
        });

        const check = (expression, label) => waitFor(() => evaluate(expression), label);
        const expectNoAbortSignalAny = async () => {
            assert.equal(await evaluate('typeof AbortSignal.any'), 'undefined');
            assert.equal(
                await evaluate(
                    `/This page couldn['’]t load/.test(document.body.innerText)`,
                ),
                false,
            );
            assert.deepEqual(
                errors.filter(error => /AbortSignal\.any/.test(error)),
                [],
            );
        };
        const go = async (host, path, content) => {
            const before = meReads;
            const { errorText } = await send('Page.navigate', { url: host + path });

            assert.equal(errorText, undefined);
            await waitFor(() => meReads > before, `session request on ${path}`);
            await check(
                `location.href === ${JSON.stringify(host + path)} && (${content})`,
                path,
            );
            await expectNoAbortSignalAny();
        };
        const click = async expression => {
            await check(
                `Boolean((${expression}) && !(${expression}).disabled)`,
                expression,
            );
            await evaluate(`(${expression}).click()`);
        };
        const selector = query => `document.querySelector(${JSON.stringify(query)})`;
        const button = label =>
            click(
                `Array.from(document.querySelectorAll('dialog[open] button')).find(button => button.textContent.trim() === ${JSON.stringify(
                    label,
                )})`,
            );
        const purchase = async () => {
            await click(selector(stripe));
            await check(
                textIn('dialog[open] h2', 'Create payment'),
                'checkout confirmation',
            );
            await click(selector('dialog[open] input[type="checkbox"]'));
            await button('OK');
        };
        const read = key => `JSON.parse(localStorage.getItem(${JSON.stringify(key)}))`;
        const openAccountPayment = async () => {
            user = account;
            reset();
            await go(origin, accountSettings, textIn('main h1', 'Profile Settings'));
            await click(selector('input[name="accountType"][value="BUSINESS"]'));
            await click(selector('input[name="subscriptionPlan"][value="2"]'));
        };

        await t.test(
            'home, sign-in and authenticated feed render with the root provider',
            async () => {
                await go(
                    origin,
                    '/',
                    `!!document.querySelector('main h2, main [role=alert]') && ${textIn(
                        'header',
                        'Sign in',
                    )}`,
                );
                await go(origin, '/sign-in', textIn('main h1', 'Sign In'));
                user = account;
                await go(
                    origin,
                    '/feed',
                    `${textIn(
                        'main',
                        'Dream vacation',
                    )} && !!document.querySelector('nav[aria-label="Main navigation"]')`,
                );
            },
        );

        await t.test(
            'checkout components in a separate production build',
            async fixtureTest => {
                user = account;
                const fixture = await buildFixture(t);
                const fixtureOrigin = await startApp(
                    fixtureTest,
                    [next, 'start', '--hostname', '127.0.0.1'],
                    settings,
                    fixture,
                );

                await fixtureTest.test(
                    'empty methods use the catalog color, 14px text and an 18px top margin',
                    async () => {
                        await send('Emulation.setDeviceMetricsOverride', {
                            width: 390,
                            height: 850,
                            deviceScaleFactor: 1,
                            mobile: false,
                        });
                        state.methods = [];
                        await go(
                            fixtureOrigin,
                            settings,
                            textIn('main h1', 'Payment test fixture'),
                        );
                        await check(
                            textIn('main p', 'No payment methods available'),
                            'empty methods',
                        );
                        assert.deepEqual(
                            await evaluate(`(() => {
            const style = getComputedStyle(document.querySelector('main p'));
            return [style.color, style.fontSize, style.marginTop];
        })()`),
                            ['rgb(141, 144, 148)', '14px', '18px'],
                        );
                        assert.ok(
                            await evaluate(
                                'document.documentElement.scrollWidth <= innerWidth',
                            ),
                        );
                        await send('Emulation.clearDeviceMetricsOverride');
                    },
                );
                await fixtureTest.test(
                    'delayed GET and SSE checkout links still need an explicit click',
                    async () => {
                        const available = {
                            ...snapshot,
                            amount: 5000,
                            autoRenew: true,
                            checkoutUrl: 'https://checkout.example/pay',
                        };
                        const queued = {
                            ...snapshot,
                            amount: 5000,
                            autoRenew: true,
                            status: 'queued',
                            checkoutUrl: null,
                        };

                        state.methods = methods;
                        // Keep the initial POST without a safe URL so this shared
                        // Chromium tab does not navigate away and break CDP Fetch.
                        state.creation = queued;
                        state.checkout = queued;
                        const openPage = () =>
                            go(
                                fixtureOrigin,
                                settings,
                                textIn('main h1', 'Payment test fixture'),
                            );
                        const hasLink = () =>
                            check(
                                textIn('dialog[open]', 'Continue payment'),
                                'checkout link',
                            );

                        await openPage();
                        await check(`!!${selector(stripe)}`, 'configured Stripe');
                        assert.equal(
                            await evaluate(
                                selector('button[aria-label="Pay with YooKassa"]'),
                            ),
                            null,
                        );
                        await purchase();
                        await check(
                            textIn('dialog[open]', 'Preparing your payment'),
                            'await link',
                        );
                        assert.equal(state.posts.length, 1);
                        assert.equal(state.posts[0].autoRenew, true);
                        state.checkout = available;
                        await button('Check status');
                        await hasLink();
                        await button('Close');
                        state.checkout = queued;
                        state.events = `data: ${JSON.stringify(available)}\n\n`;
                        await openPage();
                        await hasLink();
                        assert.equal(await evaluate('location.origin'), fixtureOrigin);
                        assert.equal(state.posts.length, 1);
                    },
                );
            },
        );

        await t.test(
            'empty origins block new orders and preserve recovery and status checks',
            async empty => {
                const fixture = await buildFixture(t, '');
                const host = await startApp(
                    empty,
                    [next, 'start', '--hostname', '127.0.0.1'],
                    settings,
                    fixture,
                );

                reset();
                await go(host, settings, textIn('main', 'No payment methods available'));
                assert.equal(await evaluate(selector(stripe)), null);
                assert.equal(
                    await evaluate(selector('button[aria-label="Pay with YooKassa"]')),
                    null,
                );
                await evaluate(
                    `localStorage.setItem('inctagram:payment:v3', JSON.stringify(${JSON.stringify(
                        pending,
                    )}))`,
                );
                await go(
                    host,
                    settings,
                    textIn('dialog[open]', 'could not be opened safely'),
                );
                assert.equal((await evaluate(read(contextKey))).orderId, pending.orderId);
                assert.equal(await evaluate(read('inctagram:payment:v3')), null);
                state.checkout = { ...snapshot, status: 'failed' };
                await button('Check status');
                await check(
                    textIn('dialog[open] h2', 'Error'),
                    'status without checkout origins',
                );
                assert.equal(state.posts.length, 0);
            },
        );

        await t.test(
            'Account Management creates and restores checkout before reconciling Success',
            async () => {
                await openAccountPayment();
                await purchase();
                await check(
                    textIn('dialog[open] h2', 'Processing'),
                    'initial checkout status',
                );
                const context = await evaluate(read(contextKey));

                assert.equal(context.planId, 2);
                assert.equal(context.paymentMethodId, 1);
                assert.ok(context.orderId);

                await go(
                    origin,
                    accountSettings,
                    textIn('dialog[open] h2', 'Processing'),
                );
                assert.deepEqual(await evaluate(read(contextKey)), context);
                state.checkout = { ...state.checkout, status: 'succeeded' };
                await button('Check status');
                await check(textIn('dialog[open] h2', 'Success'), 'reconciled PAID');
                assert.equal(state.posts.length, 1);
                await button('OK');
                await check(
                    `!${read(contextKey)}`,
                    'checkout cleared after acknowledgement',
                );
                await expectNoAbortSignalAny();
            },
        );

        await t.test(
            'logout from Account Management aborts an in-flight checkout and clears the session',
            async () => {
                await openAccountPayment();
                state.hold = true;
                await evaluate("sessionStorage.setItem('unrelated','keep')");
                await purchase();
                await waitFor(() => state.posts.length === 1, 'held POST');
                await click(
                    selector(
                        'nav[aria-label="Main navigation"] button[aria-haspopup="dialog"]',
                    ),
                );
                await button('Yes');
                await check('location.pathname === "/sign-in"', 'logout redirect');
                assert.equal(logoutCount, 1);
                const saved = await evaluate(read(contextKey));

                assert.equal(saved.requestId, state.posts[0].requestId);
                assert.equal(saved.orderId, null);
                user = account;
                await go(origin, accountSettings, textIn('main', 'Retry same payment'));
                assert.equal(state.posts.length, 1);
                assert.deepEqual(await evaluate(read(contextKey)), saved);
                assert.equal(
                    await evaluate('sessionStorage.getItem("unrelated")'),
                    'keep',
                );
                await expectNoAbortSignalAny();
            },
        );
    },
);
