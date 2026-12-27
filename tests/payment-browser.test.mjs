import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { test } from 'node:test';

import {
    billingFixture,
    key as contextKey,
    pending,
    active,
    snapshot,
    historyItem,
    plan,
} from './fixtures/billing.mjs';
import { runNavigationInChromium, waitFor } from './run-navigation-in-chromium.mjs';

const browser = process.env.LAYOUT_CHROMIUM_PATH;
const images = process.env.PAYMENT_SCREENSHOT_DIR;
const account = {
    userId: 'payment-test',
    username: 'billing',
    email: 'billing@example.test',
};
const handoffKey = `inctagram:payment:handoff:v1:${account.userId}`;
const publicProfile = username => ({
    uid: username === account.username ? account.userId : username,
    username,
    avatar: null,
    subscriptions: [],
    followers: 0,
    publications: 0,
    description: null,
    accountType: 'personal',
    firstName: null,
    lastName: null,
    country: null,
    city: null,
    aboutMe: null,
});

test(
    'payment UI integrated with Account Management in the production app',
    { skip: !browser && 'set LAYOUT_CHROMIUM_PATH' },
    async t => {
        const portProbe = createServer();

        portProbe.listen(0, '127.0.0.1');
        await once(portProbe, 'listening');
        const { port } = portProbe.address();

        await new Promise(resolve => {
            portProbe.close(resolve);
        });
        if (!process.env.PAYMENT_TEST_SERVER)
            execFileSync(process.execPath, ['scripts/prepare-standalone.mjs']);
        const origin = `http://127.0.0.1:${port}`;
        const upstreamRequests = [];
        let eventStream;
        const upstream = createServer((req, res) => {
            upstreamRequests.push({ path: req.url, auth: req.headers.authorization });
            if (req.url.endsWith(`/events?orderId=${pending.orderId}`)) {
                res.writeHead(200, { 'Content-Type': 'text/event-stream' });
                res.write(': connected\n\n');
                eventStream = res;

                return;
            }
            if (req.url.endsWith('/events?orderId=order')) {
                res.writeHead(200, { 'Content-Type': 'text/event-stream' });
                res.write('data: hello\n\n');

                return;
            }
            if (req.url.endsWith('/receipts/bad')) {
                res.writeHead(302, {
                    Location: 'https://receipt.example.invalid/attack',
                });
                res.end();

                return;
            }
            if (req.url.endsWith('/receipts/order')) {
                res.writeHead(302, { Location: 'https://receipt.example/view' });
                res.end();

                return;
            }
            const { pathname } = new URL(req.url, 'http://127.0.0.1');
            const profileMatch = pathname.match(/^\/api\/v1\/([^/]+)\/profile$/);

            if (profileMatch) {
                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(
                    JSON.stringify(publicProfile(decodeURIComponent(profileMatch[1]))),
                );

                return;
            }
            res.writeHead(404);
            res.end();
        });

        upstream.listen(0, '127.0.0.1');
        await once(upstream, 'listening');
        t.after(() => {
            upstream.closeAllConnections();
            upstream.close();
        });
        const app = spawn(
            process.execPath,
            [process.env.PAYMENT_TEST_SERVER ?? '.next/standalone/server.js'],
            {
                env: {
                    ...process.env,
                    BILLING_RECEIPT_ORIGINS: 'https://receipt.example',
                    SERVER_API_URL: `http://127.0.0.1:${upstream.address().port}`,
                    HOSTNAME: '127.0.0.1',
                    PORT: String(port),
                },
                stdio: 'ignore',
                windowsHide: true,
            },
        );

        t.after(() => app.kill());
        await waitFor(
            () =>
                fetch(`${origin}/messenger`)
                    .then(r => r.ok)
                    .catch(() => false),
            'production app',
        );
        await t.test(
            'payment success route redirects to My Profile without forwarding provider params',
            async () => {
                const response = await fetch(
                    `${origin}/payments/success?session_id=cs_test&orderId=forged&payment=success`,
                    { redirect: 'manual' },
                );

                assert.equal(response.status, 307);
                const location = new URL(response.headers.get('location'), origin);

                assert.equal(location.pathname, '/profile');
                assert.equal(location.search, '');
                assert.equal(location.hash, '');
            },
        );
        await t.test(
            'local proxy streams the first frame before EOF and isolates the receipt redirect',
            async () => {
                const base = `${origin}/api/v1/billing/`;
                const headers = { Authorization: 'Bearer fixture' };
                const response = await fetch(`${base}events?orderId=order`, {
                    headers,
                    signal: AbortSignal.timeout(8000),
                });

                assert.equal(response.headers.get('x-accel-buffering'), 'no');
                const reader = response.body.getReader();
                const chunk = await reader.read();

                assert.equal(new TextDecoder().decode(chunk.value), 'data: hello\n\n');
                await reader.cancel();
                const receipt = await fetch(`${base}receipts/order`, {
                    headers: { ...headers, 'X-Receipt-Link': '1' },
                    redirect: 'error',
                });

                assert.equal(receipt.status, 204);
                assert.equal(
                    receipt.headers.get('x-receipt-link'),
                    'https://receipt.example/view',
                );
                assert.deepEqual(
                    upstreamRequests
                        .filter(row => row.path.includes('/billing/'))
                        .map(row => row.auth),
                    [headers.Authorization, headers.Authorization],
                );
                const denied = await fetch(`${base}receipts/bad`, {
                    headers: { ...headers, 'X-Receipt-Link': '1' },
                    redirect: 'error',
                });

                assert.equal(denied.status, 502);
                assert.equal(denied.headers.get('x-receipt-link'), null);
                assert.equal(denied.headers.get('location'), null);
            },
        );
        await t.test(
            'missing receipt origins block a valid external redirect',
            async noOrigins => {
                const probe = createServer();

                probe.listen(0, '127.0.0.1');
                await once(probe, 'listening');
                const freePort = probe.address().port;

                await new Promise(resolve => {
                    probe.close(resolve);
                });
                const server = spawn(
                    process.execPath,
                    [process.env.PAYMENT_TEST_SERVER ?? '.next/standalone/server.js'],
                    {
                        env: {
                            ...process.env,
                            BILLING_RECEIPT_ORIGINS: '',
                            SERVER_API_URL: `http://127.0.0.1:${upstream.address().port}`,
                            HOSTNAME: '127.0.0.1',
                            PORT: String(freePort),
                        },
                        stdio: 'ignore',
                        windowsHide: true,
                    },
                );

                noOrigins.after(() => server.kill());
                const host = `http://127.0.0.1:${freePort}`;

                await waitFor(
                    () =>
                        fetch(`${host}/messenger`)
                            .then(res => res.ok)
                            .catch(() => false),
                    'unconfigured server',
                );
                const res = await fetch(`${host}/api/v1/billing/receipts/order`, {
                    headers: { Authorization: 'Bearer fixture', 'X-Receipt-Link': '1' },
                    redirect: 'error',
                });

                assert.equal(res.status, 502);
                assert.equal(res.headers.get('x-receipt-link'), null);
                assert.equal(res.headers.get('location'), null);
            },
        );
        const { send, evaluate, on, openTab } = await runNavigationInChromium(t, browser);
        let me = account;
        let meStatus = 200;
        let meReads = 0;

        const { state, handle, reset } = billingFixture(send, origin);
        let refreshes = 0;
        const checkoutNavigations = [];
        let checkoutSavedAtNav = null;

        on('Runtime.consoleAPICalled', ({ args }) => {
            if (args[0]?.value === 'CHECKOUT_SAVED' && args[1]?.value)
                checkoutSavedAtNav = JSON.parse(args[1].value);
        });
        on('Fetch.requestPaused', event => {
            if (
                state.liveEvents &&
                event.request.url.endsWith(`/events?orderId=${pending.orderId}`)
            ) {
                send('Fetch.continueRequest', { requestId: event.requestId });

                return;
            }
            if (event.request.url.endsWith('/auth/me') && event.request.method === 'GET')
                meReads += 1;
            if (
                event.request.url.endsWith('/auth/refresh') &&
                event.request.method === 'POST'
            )
                refreshes += 1;
            const requestUrl = new URL(event.request.url);
            const profileMatch = requestUrl.pathname.match(
                /^\/api\/v1\/([^/]+)\/profile$/,
            );

            if (profileMatch) {
                send('Fetch.fulfillRequest', {
                    requestId: event.requestId,
                    responseCode: 200,
                    responseHeaders: [
                        { name: 'Access-Control-Allow-Origin', value: origin },
                        { name: 'Access-Control-Allow-Credentials', value: 'true' },
                        { name: 'Content-Type', value: 'application/json' },
                    ],
                    body: Buffer.from(
                        JSON.stringify(
                            publicProfile(decodeURIComponent(profileMatch[1])),
                        ),
                    ).toString('base64'),
                });

                return;
            }
            if (
                event.request.url.startsWith('https://checkout.example') ||
                event.request.url.startsWith('https://yoo.example')
            ) {
                if (event.request.url.endsWith('/favicon.ico')) {
                    send('Fetch.fulfillRequest', {
                        requestId: event.requestId,
                        responseCode: 204,
                    });

                    return;
                }
                checkoutNavigations.push(event.request.url);
                send('Fetch.fulfillRequest', {
                    requestId: event.requestId,
                    responseCode: 200,
                    responseHeaders: [{ name: 'Content-Type', value: 'text/html' }],
                    body: Buffer.from(
                        '<html><body>checkout fixture</body></html>',
                    ).toString('base64'),
                });

                return;
            }
            if (!handle(event, me, meStatus))
                send('Fetch.fulfillRequest', {
                    requestId: event.requestId,
                    responseCode: 200,
                    responseHeaders: [
                        { name: 'Access-Control-Allow-Origin', value: origin },
                        { name: 'Access-Control-Allow-Credentials', value: 'true' },
                        { name: 'Content-Type', value: 'application/json' },
                    ],
                    body: Buffer.from('{}').toString('base64'),
                });
        });
        await send('Fetch.enable', {
            patterns: [
                { urlPattern: '*/api/v1/*' },
                { urlPattern: 'https://checkout.example/*' },
                { urlPattern: 'https://yoo.example/*' },
            ],
        });
        await send('Runtime.enable');
        await send('Page.enable');
        const check = (expr, label) => waitFor(() => evaluate(expr), label);
        const resize = width =>
            send('Emulation.setDeviceMetricsOverride', {
                width,
                height: 850,
                deviceScaleFactor: 1,
                mobile: false,
            });
        const screenshot = async name => {
            assert.ok(
                await evaluate('document.documentElement.scrollWidth <= innerWidth'),
                'horizontal overflow',
            );
            if (!images) return;
            await mkdir(images, { recursive: true });
            const { data } = await send('Page.captureScreenshot', { format: 'png' });

            await writeFile(join(images, `${name}.png`), Buffer.from(data, 'base64'));
        };
        const click = async selector => {
            const expr = `document.querySelector(${JSON.stringify(selector)})`;

            await check(`${expr} && !${expr}.disabled`, selector);
            await evaluate(`${expr}.click()`);
        };
        const button = async label => {
            const expr = `[...document.querySelectorAll('button')].find(el=>el.getClientRects().length && el.textContent.trim()===${JSON.stringify(
                label,
            )} && !el.disabled)`;

            await check(`!!(${expr})`, label);
            await evaluate(`(${expr}).click()`);
        };
        const modal = label =>
            check(
                `document.querySelector('dialog[open] h2')?.textContent===${JSON.stringify(
                    label,
                )}`,
                label,
            );
        let generation = 0;
        const go = async (seed = {}, query = '', context = null) => {
            eventStream?.end();
            eventStream = undefined;
            reset();
            Object.assign(state, seed);
            generation += 1;
            const { identifier } = await send('Page.addScriptToEvaluateOnNewDocument', {
                source: `
 window.generation=${generation};
 localStorage.removeItem('${contextKey}');
 localStorage.removeItem('${handoffKey}');
 if(${Boolean(context)})localStorage.setItem('${contextKey}',${JSON.stringify(
                    JSON.stringify(context && { ...context, userId: undefined }),
                )});
 sessionStorage.setItem('inctagram:billing:state','{}');
 sessionStorage.setItem('inctagram:payment:checkout','{}');
 `,
            });

            await send('Page.navigate', {
                url: `${origin}/profile/settings?part=account${query}`,
            });
            await check(
                `window.generation===${generation} && document.querySelector('main h1')?.textContent==='Profile Settings'`,
                'settings',
            );
            await send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
        };
        const saved = async () => {
            const value = await evaluate(
                `JSON.parse(localStorage.getItem('${contextKey}'))`,
            );

            return value && { ...value, userId: account.userId };
        };
        const business = () => click('input[value="BUSINESS"]');
        const plus = () => click('input[value="2"]');
        const stripe = () => click('button[aria-label="Pay with Stripe"]');
        const contains = value =>
            check(`document.body?.textContent.includes(${JSON.stringify(value)})`, value);
        const agree = async () => {
            await stripe();
            await modal('Create payment');
            await click('dialog[open] input');
        };
        const paid = () => {
            state.subscription = active;
            state.checkout = { ...snapshot, status: 'succeeded' };
        };
        const pageshow = () =>
            evaluate(
                "window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}))",
            );
        const nextSessionRead = async () => {
            const before = meReads;

            await evaluate(`(() => {
                const now = Date.now.bind(Date);
                Date.now = () => now() + 61_000;
                window.dispatchEvent(new Event('visibilitychange'));
            })()`);
            await waitFor(() => meReads > before, 'session refresh');
        };

        await t.test(
            'catalog selection, fresh consent, double click, unsafe link and success',
            async () => {
                await resize(1280);
                await go();
                await business();
                await contains('Plus');
                await click('input[value="2"]');
                await click('input[value="PERSONAL"]');
                await business();
                assert.ok(
                    await evaluate(
                        'document.querySelector(\'input[value="2"]\').checked',
                    ),
                );
                await screenshot('methods-desktop');
                await agree();
                await screenshot('confirmation-desktop');
                await click('dialog[open] button[aria-label="Close"]');
                assert.equal(state.posts.length, 0);
                await stripe();
                await modal('Create payment');
                assert.ok(
                    await evaluate(
                        '[...document.querySelectorAll("dialog[open] button")].find(el=>el.textContent==="OK").disabled',
                    ),
                );
                await click('dialog[open] input');
                await evaluate(
                    "const ok=[...document.querySelectorAll('dialog[open] button')].find(el=>el.textContent==='OK');ok.click();ok.click()",
                );
                await modal('Processing');
                await contains('could not be opened');
                await screenshot('processing-desktop');
                const attempt = await saved();

                assert.match(attempt.requestId, /^[0-9a-f-]{36}$/);
                assert.deepEqual(state.posts, [
                    {
                        planId: 2,
                        provider: 'stripe',
                        autoRenew: true,
                        requestId: attempt.requestId,
                    },
                ]);
                assert.equal(attempt.orderId, pending.orderId);
                assert.equal(attempt.paymentMethodId, 1);
                await button('Close');
                await button('View payment status');
                await modal('Processing');
                const before = meReads;

                paid();
                await button('Check status');
                await modal('Success');
                await check(
                    'document.querySelector(\'input[value="PERSONAL"]\')?.disabled',
                    'subscription updated',
                );
                assert.ok(meReads > before);
                await button('OK');
                await waitFor(async () => !(await saved()), 'acknowledged');
            },
        );
        await t.test(
            'pending reload, cancellation, foreign payment and repeated events cannot fabricate success',
            async () => {
                await go(
                    {
                        attempts: [
                            { orderId: 'other', status: 'succeeded' },
                            { orderId: 'resume', status: 'unknown' },
                        ],
                        events: 'data: {"orderId":"other"}\n\ndata: update\n\ndata: update\n\n',
                    },
                    '&payment=cancel&orderId=resume&lang=en#account',
                    pending,
                );
                await modal('Processing');
                await contains('could not be opened');
                assert.equal(
                    await evaluate('location.search+location.hash'),
                    '?part=account&payment=cancel&orderId=resume&lang=en#account',
                );
                await send('Page.reload');
                await check('!window.generation', 'reloaded');
                await modal('Processing');
                assert.deepEqual(await saved(), pending);
                paid();
                await pageshow();
                await modal('Success');
                state.attempts = [];
                await pageshow();
                await modal('Success');
                await button('OK');
                assert.equal(state.posts.length, 0);
            },
        );
        await t.test(
            'fabricated return and legacy data cannot activate Business',
            async () => {
                await go({}, '&payment=success&orderId=other');
                await check(
                    '!!document.querySelector(\'input[value="PERSONAL"]\')',
                    'personal',
                );
                assert.equal(await saved(), null);
                assert.equal(
                    await evaluate(
                        "sessionStorage.getItem('inctagram:billing:state')||sessionStorage.getItem('inctagram:payment:checkout')",
                    ),
                    null,
                );
                assert.ok(
                    await evaluate(
                        'document.querySelector(\'input[value="PERSONAL"]\')?.checked',
                    ),
                );
                assert.equal(state.reads.includes('payments'), false);
            },
        );
        await t.test(
            'empty plans, empty methods and retry after provider error',
            async () => {
                await go({ plans: [] });
                await business();
                await contains('No subscription plans available');
                await go({ methods: null });
                await business();
                await contains('Could not load payment methods');
                state.methods = [];
                await button('Retry');
                await contains('No payment methods available');
            },
        );
        await t.test('active or unknown subscription prevents purchase', async () => {
            await go({ subscription: active });
            await check(
                'document.querySelector(\'input[value="PERSONAL"]\')?.disabled',
                'active subscription',
            );
            await go({ subscription: null });
            await business();
            await contains('Plus');
            await contains('Purchase unavailable');
            await check(
                'document.querySelector(\'button[aria-label="Pay with Stripe"]\')?.disabled',
                'disabled',
            );
        });
        await t.test('pageshow dismisses stale consent on mobile', async () => {
            await resize(320);
            await go();
            await business();
            await agree();
            await screenshot('confirmation-mobile');
            await pageshow();
            await check('!document.querySelector("dialog[open]")', 'closed');
            await resize(1280);
        });
        await t.test(
            'consent cannot authorize a changed price, method or purchase permission',
            async () => {
                await go();
                await business();
                await agree();
                state.plans = [{ ...plan, id: 1, price: 200 }];
                await button('OK');
                await contains('200');
                await agree();
                state.methods = [];
                await button('OK');
                await contains('No payment methods available');
                assert.equal(state.posts.length, 0);
                await go();
                await business();
                await agree();
                state.subscription = null;
                await button('OK');
                await contains('Purchase unavailable');
                assert.equal(state.posts.length, 0);
            },
        );
        await t.test(
            'lost response stays blocked across dismiss, navigation and reload despite a similar purchase',
            async () => {
                await go({ status: 0 });
                await business();
                await agree();
                await button('OK');
                await contains('Could not confirm checkout creation');
                const attempt = await saved();

                assert.equal(attempt.orderId, null);
                await button('Dismiss');
                await button('View checkout status');
                await button('My payments');
                await button('Account Management');
                state.attempts = [{ orderId: attempt.requestId, status: 'succeeded' }];
                state.status = 409;
                await button('Retry same payment');
                await contains('expired or was already used');
                assert.deepEqual(state.posts[0], state.posts[1]);
                await send('Page.reload');
                await check('!window.generation', 'new document');
                await contains('Could not confirm checkout creation');
                assert.deepEqual(await saved(), { ...attempt, conflict: true });
                assert.equal(state.posts.length, 2);
            },
        );
        await t.test(
            'failed status read recovers, sync failure preserves success',
            async () => {
                await go({ checkout: null }, '', pending);
                await modal('Processing');
                await contains('Could not check payment status');
                meStatus = 503;
                try {
                    paid();
                    await button('Check status');
                    await modal('Success');
                    await contains('Could not update account data');
                    meStatus = 200;
                    await click('dialog[open] [role=alert] button');
                    await button('OK');
                    assert.equal(state.posts.length, 0);
                } finally {
                    meStatus = 200;
                }
            },
        );
        await t.test(
            'reconnection on another tab reconciles and invalidates history and receipts',
            async () => {
                await go({}, '', pending);
                await modal('Processing');
                await button('Close');
                await button('My payments');
                await contains('No payment history');
                const before = meReads;

                paid();
                await waitFor(
                    () =>
                        meReads > before &&
                        ['purchases', 'receipts'].every(
                            path =>
                                state.reads.filter(value => value === path).length >= 2,
                        ),
                    'background sync',
                    Date.now() + 15000,
                );
                assert.ok(state.reads.filter(path => path === 'events').length >= 2);
                await button('Account Management');
                await modal('Success');
                await button('OK');
                await pageshow();
                await check('!document.querySelector("dialog[open]")', 'closed');
            },
        );
        await t.test(
            'YooKassa checkout uses its own configured origin and rejects the Stripe origin',
            async () => {
                const order = {
                    ...snapshot,
                    provider: 'yookassa',
                    checkoutUrl: null,
                };

                await go({ creation: order, checkout: order });
                await business();
                await click('button[aria-label="Pay with YooKassa"]');
                await modal('Create payment');
                await contains('renew automatically');
                await click('dialog[open] input');
                await button('OK');
                await modal('Processing');
                assert.equal(state.posts[0].provider, 'yookassa');
                assert.equal(state.posts[0].autoRenew, true);
                state.checkout = {
                    ...order,
                    autoRenew: true,
                    checkoutUrl: 'https://yoo.example/approved',
                };
                await button('Check status');
                await contains('Continue payment');
                state.checkout = {
                    ...order,
                    autoRenew: true,
                    checkoutUrl: 'https://checkout.example/wrong-provider',
                };
                await button('Check status');
                await contains('could not be opened safely');
                assert.equal(
                    await evaluate(
                        'document.body.textContent.includes("Continue payment")',
                    ),
                    false,
                );
            },
        );
        await t.test(
            'a single SSE 401 recovers and duplicate success invalidates the session once',
            async () => {
                const event = `data: ${JSON.stringify({
                    ...snapshot,
                    status: 'succeeded',
                })}\n\n`;
                const before = meReads;

                await go(
                    {
                        streamStatuses: [401, 200],
                        refreshedToken: 'fresh',
                        events: event + event,
                    },
                    '',
                    pending,
                );
                await modal('Success');
                await button('OK');
                assert.deepEqual(
                    state.streams.map(row => row.auth),
                    ['Bearer fixture', 'Bearer fresh'],
                );
                assert.equal(meReads - before, 2);
                assert.equal(state.posts.length, 0);
            },
        );
        await t.test(
            'SSE refreshes once with the new Bearer and pauses after a second 401',
            async () => {
                const before = refreshes;

                await go(
                    { streamStatuses: [401, 401], refreshedToken: 'renewed' },
                    '',
                    pending,
                );
                await contains('Could not check payment status');
                assert.deepEqual(
                    state.streams.map(row => row.auth),
                    ['Bearer fixture', 'Bearer renewed'],
                );
                assert.equal(refreshes - before, 2); // Initial token and one 401 refresh.
                assert.deepEqual(await saved(), pending);
                await new Promise(resolve => {
                    setTimeout(resolve, 2200);
                });
                assert.equal(state.streams.length, 2);
                state.events = `data: ${JSON.stringify({
                    ...snapshot,
                    status: 'canceled',
                })}\n\n`;
                await button('Check status');
                await modal('Payment canceled');
                assert.equal(state.streams.length, 3);
                assert.equal(state.posts.length, 0);
            },
        );
        const logoutDuring = async status => {
            await go(
                {
                    checkout: {
                        ...snapshot,
                        status,
                        checkoutUrl: 'https://checkout.example/pay',
                    },
                },
                '',
                pending,
            );
            await modal('Processing');
            await contains(
                status === 'queued' ? 'Preparing your payment' : 'Verifying your payment',
            );
            if (status === 'reconciliation_required')
                assert.equal(
                    await evaluate(
                        'document.body.textContent.includes("Continue payment")',
                    ),
                    false,
                );
            await button('Close');
            await click(
                'nav[aria-label="Main navigation"] button[aria-haspopup="dialog"]',
            );
            await button('Yes');
            await check('location.pathname==="/sign-in"', 'signed out');
            assert.deepEqual(await saved(), pending);
            const before = state.reads.length;

            await send('Page.navigate', {
                url: `${origin}/profile/settings?part=account`,
            });
            await modal('Processing');
            await waitFor(
                () =>
                    state.reads.slice(before).includes(`checkout/${pending.orderId}`) &&
                    state.streams.length >= 2,
                'restored order',
            );
            assert.deepEqual(await saved(), pending);
            assert.equal(state.posts.length, 0);
        };

        await t.test('logout while queued', () => logoutDuring('queued'));
        await t.test('logout during reconciliation', () =>
            logoutDuring('reconciliation_required'),
        );
        await t.test('logout and foreign storage isolate sessions', async () => {
            await go({}, '', pending);
            await modal('Processing');
            await button('Close');
            await click(
                'nav[aria-label="Main navigation"] button[aria-haspopup="dialog"]',
            );
            await button('Yes');
            await check('location.pathname==="/sign-in"', 'signed out');
            assert.deepEqual(await saved(), pending);
            me = { ...account, userId: 'second' };
            const login = async () => {
                await send('Page.navigate', {
                    url: `${origin}/profile/settings?part=account`,
                });
                await check(
                    'document.querySelector("main h1")?.textContent==="Profile Settings"',
                    'login',
                );
            };

            try {
                await login();
                await business();
                await agree();
                await button('OK');
                await modal('Processing');
                const second = await evaluate(
                    "JSON.parse(localStorage.getItem('inctagram:payment:v4:second'))",
                );

                assert.notEqual(second.requestId, pending.requestId);
                assert.deepEqual(await saved(), pending);
                await button('Close');
                await click(
                    'nav[aria-label="Main navigation"] button[aria-haspopup="dialog"]',
                );
                await button('Yes');
                await check('location.pathname==="/sign-in"', 'second logout');
            } finally {
                me = account;
            }
            await login();
            await modal('Processing');
            await contains('could not be opened');
            assert.deepEqual(await saved(), pending);
            assert.equal(state.posts.length, 1);
        });
        await t.test(
            'catalog error exposes retry, replacement updates radio values',
            async () => {
                await go({ plans: null, delay: 250 });
                await check(
                    '!!document.querySelector(\'[aria-label="Loading subscription options"]\')',
                    'loading',
                );
                await contains('Could not load subscription options');
                state.plans = [plan];
                await button('Retry');
                await business();
                await click('input[value="2"]');
                await agree();
                state.plans = [{ ...plan, id: 9 }];
                await button('OK');
                await check(
                    'document.querySelector(\'input[value="9"]\')?.checked',
                    'replacement',
                );
                assert.equal(state.posts.length, 0);
            },
        );
        await t.test(
            '401 never refreshes or repeats POST, Back to payment requires new consent',
            async () => {
                await go({ status: 401 });
                await business();
                await click('input[value="2"]');
                await agree();
                const before = refreshes;

                await button('OK');
                await modal('Error');
                assert.equal(refreshes, before);
                assert.equal(state.posts.length, 1);
                await button('Back to payment');
                await check(
                    'document.querySelector(\'button[aria-label="Pay with Stripe"]\')?.dataset.preferred==="true"',
                    'restored method',
                );
                await stripe();
                await modal('Create payment');
                assert.equal(
                    await evaluate('document.querySelector("dialog input").checked'),
                    false,
                );
                state.status = 202;
                await click('dialog[open] input');
                await button('OK');
                await modal('Processing');
                assert.equal(state.posts.length, 2);
                assert.notEqual(state.posts[0].requestId, state.posts[1].requestId);
            },
        );

        const otherTab = async (testCase, fallback = false) => {
            const peer = await openTab();

            let closed = false;
            const close = async () => {
                if (!closed) {
                    await peer.close();
                    closed = true;
                }
            };

            testCase.after(close);
            const fixture = billingFixture(peer.send, origin, state);

            peer.on('Fetch.requestPaused', event => {
                if (!fixture.handle(event, me, meStatus))
                    peer.send('Fetch.fulfillRequest', {
                        requestId: event.requestId,
                        responseCode: 200,
                        body: Buffer.from('{}').toString('base64'),
                    });
            });
            await peer.send('Page.enable');
            await peer.send('Fetch.enable', { patterns: [{ urlPattern: '*/api/v1/*' }] });
            if (fallback)
                await peer.send('Page.addScriptToEvaluateOnNewDocument', {
                    source: "Object.defineProperty(navigator,'locks',{value:undefined})",
                });
            await peer.send('Page.navigate', {
                url: `${origin}/profile/settings?part=account`,
            });
            const until = (expression, label) =>
                waitFor(() => peer.evaluate(expression), label);

            await until(
                'document.querySelector("main h1")?.textContent==="Profile Settings"',
                'other tab',
            );

            assert.equal(await peer.evaluate('!navigator.locks'), fallback);

            return { ...peer, until, close };
        };
        const retryButton =
            '[...document.querySelectorAll("button")].find(el=>el.textContent.trim()==="Retry same payment")';
        const startHeld = async fallback => {
            await go({ hold: true });
            if (fallback)
                await evaluate(
                    "Object.defineProperty(navigator,'locks',{value:undefined})",
                );
            await business();
            await agree();
            await button('OK');
            await waitFor(() => state.held.length === 1, 'first POST');
        };
        const retryDuringCreate = async (testCase, fallback, peerFallback = fallback) => {
            await startHeld(fallback);
            const peer = await otherTab(testCase, peerFallback);

            assert.equal(await evaluate('!navigator.locks'), fallback);

            await peer.until(
                `!!(${retryButton}) || document.body.textContent.includes("another tab")`,
                'retry or waiting',
            );
            await peer.evaluate(`(${retryButton})?.click()`);
            await waitFor(
                async () =>
                    state.posts.length > 1 ||
                    peer.evaluate('document.body.textContent.includes("another tab")'),
                'competitor handled',
            );
            if (state.posts.length > 1) {
                await state.held.shift()(401);
                await modal('Error');
                await state.held.shift()(202);
            }
            assert.deepEqual(
                {
                    posts: state.posts.length,
                    peak: state.peak,
                    ids: new Set(state.posts.map(row => row.requestId)).size,
                    stored: !!(await saved()),
                },
                { posts: 1, peak: 1, ids: 1, stored: true },
            );
            await state.held.shift()(202);
            await peer.until(
                'document.querySelector("dialog[open] h2")?.textContent==="Processing"',
                'peer resumes order',
            );
            assert.equal((await saved()).orderId, snapshot.orderId);
            assert.equal(state.posts.length, 1);
        };

        await t.test('Web Locks reject retry in a second tab during creation', testCase =>
            retryDuringCreate(testCase, false),
        );
        await t.test(
            'IndexedDB rejects retry in a second tab during creation',
            testCase => retryDuringCreate(testCase, true),
        );
        await t.test('a fallback tab cannot retry a Web Lock owner', tc =>
            retryDuringCreate(tc, false, true),
        );
        await t.test('a Web Locks tab cannot retry an IndexedDB owner', tc =>
            retryDuringCreate(tc, true, false),
        );
        const withoutLocks = "Object.defineProperty(navigator,'locks',{value:undefined})";
        const resumed =
            'document.querySelector("dialog[open] h2")?.textContent==="Processing"';
        const lost = { ...pending, orderId: null };
        const peerConsent = async peer => {
            const peerClick = async selector => {
                const element = `document.querySelector(${JSON.stringify(selector)})`;

                await peer.until(`${element} && !${element}.disabled`, selector);
                await peer.evaluate(`${element}.click()`);
            };

            await peerClick('input[value="BUSINESS"]');
            await peerClick('button[aria-label="Pay with Stripe"]');
            await peerClick('dialog[open] input');
            const action =
                '[...document.querySelectorAll("dialog[open] button")].find(el=>el.textContent==="OK"&&!el.disabled)';

            await peer.until(`!!(${action})`, 'peer confirmation');

            return action;
        };
        const simultaneous = async (testCase, fallback, retry) => {
            await go({ hold: true }, '', retry ? lost : null);
            if (fallback) await evaluate(withoutLocks);
            const peer = await otherTab(testCase, fallback);
            let action = retryButton;

            if (retry) {
                await check(`!!(${action})`, 'retry available');
                await peer.until(`!!(${action})`, 'peer retry available');
            } else {
                await business();
                await agree();
                action = await peerConsent(peer);
            }
            const press = `(${action})?.click()`;

            await Promise.all([evaluate(press), peer.evaluate(press)]);
            await waitFor(() => state.held.length > 0, 'one concurrent POST');
            const waiting = 'document.body.textContent.includes("another tab")';

            await waitFor(
                async () =>
                    state.posts.length > 1 ||
                    (await evaluate(waiting)) ||
                    peer.evaluate(waiting),
                'other tab waiting',
            );
            assert.equal(state.peak, 1);
            assert.equal(state.posts.length, 1);
            if (retry) assert.equal(state.posts[0].requestId, lost.requestId);
            await state.held.shift()();
            await Promise.all([modal('Processing'), peer.until(resumed, 'peer resumed')]);
            assert.equal(state.posts.length, 1);
            assert.equal((await saved()).orderId, snapshot.orderId);
        };

        await t.test('simultaneous initial confirmations send one POST', tc =>
            simultaneous(tc, false, false),
        );
        await t.test('simultaneous retries send one POST', tc =>
            simultaneous(tc, false, true),
        );
        await t.test('IndexedDB serializes initial confirmations', tc =>
            simultaneous(tc, true, false),
        );
        await t.test('IndexedDB serializes retries', tc => simultaneous(tc, true, true));
        const ownerCloses = async (testCase, fallback) => {
            await go({ hold: true });
            if (fallback) await evaluate(withoutLocks);
            const peer = await otherTab(testCase, fallback);

            const action = await peerConsent(peer);

            await peer.evaluate(`(${action}).click()`);
            await waitFor(() => state.held.length === 1, 'held creation');
            await contains('another tab');
            await peer.close();
            // The paused CDP request belongs to the closed target and cannot be fulfilled.
            state.held.shift();
            if (fallback)
                await evaluate(
                    'Date.now=(()=>{const now=Date.now;return ()=>now()+61000})()',
                );
            await contains('Retry same payment');
            assert.equal(state.posts.length, 1);
            await button('Retry same payment');
            await waitFor(
                () => state.held.length === 1,
                'explicit retry after owner closed',
            );
            assert.deepEqual(state.posts[1], state.posts[0]);
            assert.equal(state.peak, 1);
            await state.held.shift()();
            await modal('Processing');
        };

        await t.test('closing the Web Lock owner permits only a manual retry', tc =>
            ownerCloses(tc, false),
        );
        await t.test('expired IndexedDB owner permits only the same manual retry', tc =>
            ownerCloses(tc, true),
        );
        await t.test(
            'an expired IndexedDB owner cannot remove the request on a late 401',
            async () => {
                await startHeld(true);
                const attempt = await saved();

                await evaluate(
                    'Date.now=(()=>{const now=Date.now;return ()=>now()+61000})()',
                );
                await state.held.shift()(401);
                await contains('Retry same payment');
                assert.deepEqual(await saved(), attempt);
                await button('Retry same payment');
                await waitFor(() => state.held.length === 1, 'retry after expiration');
                assert.deepEqual(state.posts[0], state.posts[1]);
                assert.equal(state.peak, 1);
                await state.held.shift()(400);
                await contains('Retry same payment');
                assert.deepEqual(await saved(), attempt);
            },
        );
        const staleFailure = async (testCase, code) => {
            await startHeld(false);
            const peer = await otherTab(testCase);
            const current = await saved();
            const updated =
                code === 401
                    ? { ...current, orderId: snapshot.orderId }
                    : { ...lost, requestId: crypto.randomUUID() };

            await peer.evaluate(
                `localStorage.setItem('${contextKey}',JSON.stringify(${JSON.stringify({
                    ...updated,
                    userId: undefined,
                })}))`,
            );
            await waitFor(
                async () => (await saved())?.requestId === updated.requestId,
                'replacement visible',
            );
            await state.held.shift()(code);
            if (code === 401) await modal('Processing');
            else await contains('Retry same payment');
            assert.deepEqual(await saved(), updated);
            assert.equal(state.posts.length, 1);
            assert.equal(state.peak, 1);
        };

        await t.test('late 401 preserves confirmed order', tc => staleFailure(tc, 401));
        await t.test('late 400 preserves newer attempt', tc => staleFailure(tc, 400));
        await t.test('inaccessible IndexedDB or localStorage prevents POST', async () => {
            const blocked = async setup => {
                await go();
                await evaluate(`${setup};void 0`);
                await business();
                await agree();
                await button('OK');
                await check(
                    'document.body.textContent.includes("browser storage")',
                    'storage unavailable',
                );
                assert.equal(state.posts.length, 0);
            };

            await blocked(
                `${withoutLocks}; Object.defineProperty(window,'indexedDB',{value:undefined})`,
            );
            await blocked(
                "Object.defineProperty(window,'localStorage',{value:undefined})",
            );
        });
        await t.test(
            'a competing tab reserves the attempt while consent is being verified',
            async () => {
                await go();
                await business();
                await agree();
                await send('Runtime.evaluate', {
                    expression: "window.peer=window.open('about:blank','billing-peer')",
                    userGesture: true,
                });
                await evaluate(
                    `void window.peer.navigator.locks.request('${contextKey}',()=>new Promise(resolve=>{window.releaseLock=resolve}))`,
                );
                await check('!!window.releaseLock', 'competing tab has lock');
                await button('OK');
                await contains('Cannot reserve this payment');
                const { result } = await send('Runtime.evaluate', {
                    expression: `navigator.locks.query().then(info=>info.pending.some(item=>item.name==='${contextKey}'))`,
                    awaitPromise: true,
                    returnByValue: true,
                });

                assert.equal(result.value, false);
                await evaluate(
                    `window.peer.localStorage.setItem('${contextKey}',JSON.stringify(${JSON.stringify(
                        { ...pending, userId: undefined },
                    )}));window.releaseLock()`,
                );
                await modal('Processing');
                assert.equal(state.posts.length, 0);
                assert.deepEqual(await saved(), pending);
                await evaluate('window.peer.close()');
            },
        );
        await t.test(
            'without Web Locks a queued order can fail and requires fresh consent',
            async () => {
                const queued = { ...snapshot, status: 'queued' };

                await go({ creation: queued, checkout: queued });
                await evaluate(
                    "Object.defineProperty(navigator,'locks',{value:undefined,configurable:true})",
                );
                await business();
                await agree();
                await button('OK');
                await modal('Processing');
                await contains('Preparing your payment');
                assert.equal(state.posts.length, 1);
                state.checkout = { ...snapshot, status: 'failed' };
                await button('Check status');
                await modal('Error');
                await button('Back to payment');
                await stripe();
                await modal('Create payment');
                assert.equal(
                    await evaluate(
                        'document.querySelector("dialog[open] input").checked',
                    ),
                    false,
                );
            },
        );
        await t.test(
            'a matching authenticated SSE cancellation stops monitoring without history reads',
            async () => {
                await go(
                    {
                        events: `data: ${JSON.stringify({
                            ...snapshot,
                            status: 'canceled',
                        })}\n\n`,
                    },
                    '',
                    pending,
                );
                await modal('Payment canceled');
                assert.deepEqual(state.streams[0], {
                    id: pending.orderId,
                    auth: 'Bearer fixture',
                });
                assert.equal(state.reads.includes('payments'), false);
                await button('Back to payment');
                await waitFor(async () => !(await saved()), 'cancellation acknowledged');
                assert.equal(await saved(), null);
            },
        );
        await t.test(
            'a full 100-row final page probes exactly one further purchase',
            async () => {
                await go({
                    purchases: Array.from({ length: 100 }, (_, i) => ({
                        ...historyItem,
                        orderId: String(i),
                    })),
                });
                await button('My payments');
                await click('[aria-label="Items per page"]');
                await click('[role=option]:nth-child(5)');
                await check(
                    'document.querySelectorAll("tbody tr").length===100',
                    'large page',
                );
                assert.ok(
                    state.pages.some(
                        row =>
                            row.offset === 100 &&
                            row.limit === 1 &&
                            row.path === 'purchases',
                    ),
                );
                assert.equal(
                    await evaluate(
                        'document.querySelector("[aria-label^=Next]")?.disabled',
                    ),
                    true,
                );
            },
        );
        const currencies = ['USD', 'RUB', 'USD', 'RUB', 'USD'];
        const history = Array.from({ length: 41 }, (_, index) => ({
            ...historyItem,
            orderId: String(index),
            paidAt: '2026-01-01T00:00:00Z',
            amount: index * 100,
            currency: currencies[index] ?? 'USD',
            planName: 'Daily',
            provider: 'stripe',
        }));
        const replaceHistory = payments => {
            state.purchases = payments;
        };

        await t.test(
            'receipt actions match only their order and failed receipt loading leaves purchases visible',
            async () => {
                await go({
                    purchases: history,
                    receipts: [
                        {
                            orderId: '2',
                            paidAt: historyItem.paidAt,
                            amount: 200,
                            currency: 'USD',
                            provider: 'stripe',
                        },
                    ],
                });
                await button('My payments');
                await contains('Receipt');
                await check(
                    'document.querySelectorAll("tbody tr")[2]?.textContent.includes("View")',
                    'receipt action',
                );
                assert.equal(
                    await evaluate(
                        '[...document.querySelectorAll("tbody button")].filter(el=>el.textContent==="View").length',
                    ),
                    1,
                );
                await go({ purchases: history, receipts: null });
                await button('My payments');
                await contains('Daily');
                assert.equal(state.reads.includes('payments'), false);
            },
        );
        const currentPage =
            'document.querySelector("button[aria-current=page]")?.textContent';
        const advance = async count => {
            if (count <= 1) return;
            await advance(count - 1);
            await button(String(count));
            await check(`${currentPage}==="${count}"`, 'next page');
        };
        const pageSize = 'document.querySelector(\'[aria-label="Items per page"]\')';
        const rows = 'document.querySelectorAll("tbody tr")';
        const alert = 'document.querySelector("main [role=alert]")';
        const loadError =
            'document.body?.textContent.includes("Failed to load payment history")';
        const ready = 'document.querySelector("table[aria-busy=false]")';
        // Allow for the automatic retries and backoff before the query reports an error.
        const waitForHistoryError = expression =>
            waitFor(
                () => evaluate(expression),
                'payment history error',
                Date.now() + 15_000,
            );

        await t.test(
            'payment history retries a failed initial load and shows empty data',
            async () => {
                await go({ purchases: null, delay: 250 });
                await button('My payments');
                await check(
                    `${rows}.length === 5 && ${rows}[0].ariaHidden === "true"`,
                    'skeleton',
                );
                await waitForHistoryError(loadError);
                assert.equal(
                    await evaluate(`!!${alert} || !!document.querySelector("table")`),
                    false,
                );
                await replaceHistory([]);
                await button('Retry');
                await check(
                    '[...document.querySelectorAll("button:disabled")].some(b => b.textContent === "Loading...")',
                    'retry disabled',
                );
                await check(
                    `${ready}?.textContent.includes("No payment history")`,
                    'empty history',
                );
                assert.equal(await evaluate(`!!${pageSize}`), false);
            },
        );
        await t.test(
            'payment history survives refetch failures and dismisses each alert once',
            async () => {
                await go({ purchases: history, delay: 150 });
                await button('My payments');
                await advance(5);
                await check(
                    `${rows}.length === 1 && ${currentPage} === "5"`,
                    'last page',
                );
                const lastRow = await evaluate(`${rows}[0].textContent`);
                const cached = `${ready} && ${currentPage} === "5" && ${rows}[0].textContent === ${JSON.stringify(
                    lastRow,
                )}`;

                await replaceHistory(null);
                await nextSessionRead();
                await check(cached, 'cached page during refresh');
                await waitForHistoryError(`!!${alert}`);
                assert.equal(await evaluate(`${cached} && !${loadError}`), true);
                await click('main [aria-label="Dismiss alert"]');
                await check(`!${alert}`, 'dismissed alert');
                await nextSessionRead();
                assert.equal(await evaluate(`${cached} && !${alert}`), true);
                await waitForHistoryError(`!!${alert}`);
                await replaceHistory(history);
                await nextSessionRead();
                await check(
                    `!${alert} && ${cached}`,
                    'successful refresh clears the alert',
                );
                await replaceHistory(history.slice(0, 13));
                await nextSessionRead();
                await check(
                    `!${alert} && ${currentPage} === "2" && ${rows}.length === 3`,
                    'recovery on last available page',
                );
            },
        );
        await t.test('payment history scrolls inside the table on mobile', async () => {
            await resize(320);
            try {
                await go({ purchases: history, delay: 150 });
                await button('My payments');
                await check(`${ready} && ${rows}.length === 10`, 'mobile history');
                await screenshot('payment-history-mobile');
                assert.ok(
                    await evaluate(`(() => {
                        const wrapper = ${ready}.parentElement;
                        wrapper.scrollLeft = 100;
                        return wrapper.scrollLeft > 0;
                    })()`),
                );
            } finally {
                await resize(1280);
            }
        });
        await t.test(
            'page size resets the page and a new user starts with default pagination',
            async () => {
                await go({ purchases: history, delay: 150 });
                await button('My payments');
                await check(`${rows}.length === 10`, 'first page');
                assert.equal(
                    await evaluate(`['USD','RUB','USD','RUB','USD'].every((currency, index) => {
                        const options = currency ? { style: 'currency', currency } : {};
                        const expected = new Intl.NumberFormat(undefined, options).format(index);
                        return ${rows}[index].cells[2].textContent === expected;
                    })`),
                    true,
                );
                await advance(5);
                await check(`${rows}.length === 1`, 'last payment');
                await click('[aria-label="Items per page"]');
                assert.deepEqual(
                    await evaluate(
                        '[...document.querySelectorAll("[role=option]")].map(el => el.textContent)',
                    ),
                    ['10', '20', '30', '50', '100'],
                );
                await click('[role=option]:nth-child(2)');
                await check(
                    `${currentPage} === "1" && ${rows}.length === 20`,
                    'new page size',
                );
                await advance(3);
                assert.ok(
                    state.pages.some(
                        row =>
                            row.path === 'purchases' &&
                            row.offset === 40 &&
                            row.limit === 21,
                    ),
                );
                await check(
                    `${currentPage} === "3" && ${rows}.length === 1`,
                    'new last page',
                );
                me = { ...account, userId: 'other-user' };
                try {
                    await nextSessionRead();
                    await check(
                        `${currentPage} === "1" && ${pageSize}?.textContent === "10" && ${rows}.length === 10`,
                        'default pagination for the next user',
                    );
                } finally {
                    me = account;
                }
            },
        );
        await t.test(
            '401 stops the session and the same account recovers without POST',
            async () => {
                await go({}, '', pending);
                await modal('Processing');
                meStatus = 401;
                try {
                    await nextSessionRead();
                    await check(
                        'location.pathname==="/sign-in"',
                        'unauthorized redirect',
                    );
                    assert.deepEqual(await saved(), pending);
                } finally {
                    meStatus = 200;
                }
                await send('Page.navigate', {
                    url: `${origin}/profile/settings?part=account`,
                });
                await modal('Processing');
                await contains('could not be opened');
                assert.equal(state.posts.length, 0);
                assert.deepEqual(await saved(), pending);
            },
        );
        await t.test(
            'guest during pending hides the order and preserves recovery',
            async () => {
                await go({}, '', pending);
                await modal('Processing');
                me = null;
                try {
                    await nextSessionRead();
                    await check('location.pathname==="/sign-in"', 'guest redirect');
                    assert.deepEqual(await saved(), pending);
                } finally {
                    me = account;
                }
            },
        );
        await t.test(
            'temporary session API error preserves PENDING and the purchase block',
            async () => {
                await go({}, '', pending);
                await modal('Processing');
                meStatus = 503;
                try {
                    await nextSessionRead();
                    await button('Close');
                    await button('View payment status');
                    await modal('Processing');
                    assert.equal((await saved()).orderId, pending.orderId);
                } finally {
                    meStatus = 200;
                }
            },
        );
        const original = { ...snapshot, checkoutUrl: 'https://checkout.example/pay' };
        const revised = { ...original, amount: 12500 };
        const attempt = { ...pending, confirmedPrice: 10 };
        const confirm = 'Confirm payment conditions';
        const proceed = 'Continue payment';
        const warning = 'Payment conditions differ';
        const verifying = 'Verifying payment conditions';
        const dialogText = "document.querySelector('dialog[open]')?.textContent";
        const absent = async label => {
            assert.equal(
                await evaluate(`${dialogText}?.includes(${JSON.stringify(label)})`),
                false,
                label,
            );
        };
        const emit = (...orders) =>
            eventStream.write(
                orders.map(order => `data: ${JSON.stringify(order)}\n\n`).join(''),
            );
        const openLive = async (autoRenew = false) => {
            checkoutNavigations.length = 0;
            await go({ checkout: { ...original, autoRenew }, liveEvents: true }, '', {
                ...attempt,
                autoRenew,
            });
            await contains(proceed);
            await evaluate(
                `window.previousPaymentAction = [...document.querySelectorAll('dialog[open] button')].find(el => el.textContent.trim() === '${proceed}'); void 0`,
            );
            await waitFor(() => eventStream, 'live SSE connection');
            state.holdReads = true;
        };
        const heldRead = async () => {
            await waitFor(() => state.heldReads.length, 'paused GET');
            assert.equal(state.heldReads.length, 1);
        };
        const release = async (order, code = 200) => {
            await heldRead();
            await state.heldReads.shift()(order, code);
        };
        const blocked = async (posts = 0) => {
            await heldRead();
            await contains(verifying);
            await absent(warning);
            await absent('could not be opened safely');
            await absent('Could not verify');
            // Try all payment actions, including a status check while the GET is held.
            await evaluate(`window.previousPaymentAction?.click();
            document.querySelectorAll('dialog[open] button').forEach(el => {
                if (['${proceed}', '${confirm}', 'Check status'].includes(el.textContent.trim())) el.click();
            })`);
            await absent(proceed);
            await absent(confirm);
            assert.equal(state.heldReads.length, 1);
            assert.equal(state.posts.length, posts);
            assert.deepEqual(checkoutNavigations, []);
        };
        const review = async order => {
            await contains(warning);
            await contains(`Auto-renewal: ${order.autoRenew ? 'on' : 'off'}`);
            await check(
                `${dialogText}?.includes(new Intl.NumberFormat(undefined, {style:'currency', currency:'${order.currency}'}).format(${order.amount}/100))`,
                'actual amount and currency',
            );
            await contains(confirm);
            await absent(proceed);
            assert.deepEqual(checkoutNavigations, []);
        };
        const changedTerms = async (order, before = false) => {
            await openLive(before);
            emit(order);
            await blocked();
            await release(order);
            await review(order);
            await button(confirm);
            await contains(proceed);
            assert.equal(state.posts.length, 0);
            assert.deepEqual(checkoutNavigations, []);
        };

        await t.test('live SSE amount change locks an open order during GET', () =>
            changedTerms(revised),
        );
        await t.test('live SSE currency change locks the previous link', () =>
            changedTerms({ ...original, currency: 'RUB' }),
        );
        await t.test('live SSE turns renewal on for a one-time order', () =>
            changedTerms({ ...original, autoRenew: true }),
        );
        await t.test('live SSE turns renewal off for a recurring order', () =>
            changedTerms(original, true),
        );
        await t.test('live SSE changes amount and renewal together', () =>
            changedTerms({ ...revised, autoRenew: true }),
        );
        await t.test(
            'a newer SSE conflict keeps the dialog locked between consecutive GETs',
            async () => {
                const newest = { ...revised, amount: 15000, autoRenew: true };

                await openLive();
                emit(revised, newest, newest);
                await blocked();
                await release(revised);
                await blocked();
                await release(newest);
                await review(newest);
                assert.equal(state.heldReads.length, 0);
            },
        );
        await t.test(
            'live SSE withdrawal and replacement require a verified link',
            async () => {
                await openLive();
                emit(snapshot);
                await blocked();
                await release(snapshot);
                await check(
                    `!${dialogText}?.includes('${verifying}')`,
                    'withdrawal verified',
                );
                await absent(proceed);
                await absent(confirm);
                const replacement = {
                    ...original,
                    checkoutUrl: 'https://checkout.example/new',
                };

                emit(replacement);
                await blocked();
                await release(replacement);
                await contains(proceed);
                assert.deepEqual(checkoutNavigations, []);
                await button(proceed);
                await waitFor(() => checkoutNavigations.length, 'manual navigation');
                assert.deepEqual(checkoutNavigations, [replacement.checkoutUrl]);
            },
        );
        await t.test(
            'ordinary GET leaves actions available until it reports a conflict',
            async () => {
                await openLive();
                await button('Check status');
                await heldRead();
                await contains(proceed);
                await release(revised);
                await blocked();
                await button('Close');
                await button('View payment status');
                await modal('Processing');
                await blocked();
                await release(original);
                await contains(proceed);
                await absent(confirm);
                assert.deepEqual(checkoutNavigations, []);
            },
        );
        const mismatchedPost = async order => {
            checkoutNavigations.length = 0;
            await go({
                creation: order,
                checkout: order,
                keepCheckoutTerms: true,
                holdReads: true,
                liveEvents: true,
            });
            await business();
            await plus();
            await agree();
            await button('OK');
            await blocked(1);
            const context = await saved();

            assert.equal(context.confirmedPrice, 50);
            assert.equal(context.requestId, state.posts[0].requestId);
            await release(order);
            await review(order);
            await button(confirm);
            await contains(proceed);
            assert.deepEqual(await saved(), context);
            assert.equal(state.posts.length, 1);
            assert.deepEqual(checkoutNavigations, []);
        };

        await t.test('POST changes $50 to $125 and cannot be confirmed before GET', () =>
            mismatchedPost({ ...revised, autoRenew: true }),
        );
        await t.test('POST changes renewal and cannot be confirmed before GET', () =>
            mismatchedPost({ ...original, amount: 5000 }),
        );
        await t.test(
            'restored order with a first conflicting SSE stays blocked until GET',
            async () => {
                const order = {
                    ...original,
                    amount: 12500,
                    autoRenew: true,
                };

                checkoutNavigations.length = 0;
                await go(
                    {
                        checkout: order,
                        holdReads: true,
                        liveEvents: true,
                    },
                    '',
                    { ...pending, confirmedPrice: 10, autoRenew: false },
                );
                await modal('Processing');
                await waitFor(() => eventStream, 'live SSE connection');
                await heldRead();
                emit(order);
                await contains(verifying);
                await absent(warning);
                await absent(confirm);
                await absent(proceed);
                assert.equal(state.heldReads.length, 1);
                await release(order);
                await review(order);
                assert.equal(checkoutNavigations.length, 0);
                await button(confirm);
                await contains(proceed);
                assert.equal(checkoutNavigations.length, 0);
            },
        );
        await t.test(
            'failed verification keeps the order locked until a successful retry',
            async () => {
                await openLive();
                emit(revised);
                await blocked();
                await release({}, 500);
                await contains('Could not verify payment conditions');
                await absent(verifying);
                await absent(proceed);
                await absent(confirm);
                assert.deepEqual(await saved(), attempt);
                await button('Check status');
                await blocked();
                await release(revised);
                await review(revised);
                assert.deepEqual(await saved(), attempt);
            },
        );
        await t.test(
            'terminal SSE cancels pending verification and ignores the delayed GET',
            async () => {
                await openLive();
                emit(revised);
                await blocked();
                emit({ ...original, status: 'canceled' });
                await modal('Payment canceled');
                await release(revised);
                await absent(verifying);
                await absent(confirm);
                await absent(proceed);
                await modal('Payment canceled');
            },
        );
        await t.test(
            'logout while verifying preserves the attempt and ignores a late GET',
            async () => {
                await openLive();
                emit(revised);
                await blocked();
                await button('Close');
                await click(
                    'nav[aria-label="Main navigation"] button[aria-haspopup="dialog"]',
                );
                me = null;
                try {
                    await button('Yes');
                    await check('location.pathname==="/sign-in"', 'signed out');
                    await release(revised);
                    assert.deepEqual(await saved(), attempt);
                    assert.deepEqual(checkoutNavigations, []);
                } finally {
                    me = account;
                }
            },
        );
        await t.test(
            'switching users during verification isolates the next session',
            async () => {
                await openLive();
                emit(revised);
                await blocked();
                me = { ...account, userId: 'new-owner' };
                try {
                    await nextSessionRead();
                    await check(
                        '!document.querySelector("dialog[open]")',
                        'old order closed',
                    );
                    await release(revised);
                    await business();
                    await agree();
                    await modal('Create payment');
                    await absent(verifying);
                    await absent(proceed);
                    await absent(confirm);
                    assert.deepEqual(await saved(), attempt);
                    assert.equal(state.posts.length, 0);
                } finally {
                    me = account;
                }
            },
        );
        const dismiss = 'dialog[open] [aria-label="Dismiss alert"]';
        const checkWarningLayout = async width => {
            await resize(width);
            await check(
                `(() => {
                const dialog = document.querySelector('dialog[open]');
                const alert = dialog.querySelector('[role=alert]');
                const rect = alert.getBoundingClientRect();
                const close = alert.querySelector('button').getBoundingClientRect();
                const bounds = dialog.getBoundingClientRect();
                for (let node = alert; node !== dialog; node = node.parentElement) {
                    if (['absolute', 'fixed'].includes(getComputedStyle(node).position)) return false;
                }
                return dialog.scrollWidth <= dialog.clientWidth &&
                    [...dialog.querySelectorAll('button')].every(el => el.scrollHeight <= el.clientHeight) &&
                    rect.left >= bounds.left && rect.right <= bounds.right &&
                    close.bottom <= alert.querySelector('span').getBoundingClientRect().top &&
                    [...dialog.querySelectorAll('p,button')].every(el => {
                        const other = el.getBoundingClientRect();
                        return alert.contains(el) || other.bottom <= rect.top || other.top >= rect.bottom;
                    });
            })()`,
                'warning fits without covering controls',
            );
            await screenshot(`payment-conditions-${width}`);
        };

        await t.test(
            'dismissal is independent of consent and resets on changed conditions',
            async () => {
                await openLive();
                emit(revised);
                await blocked();
                await release(revised);
                await review(revised);
                try {
                    await [1920, 1440, 1280, 1024, 768, 640, 375, 320].reduce(
                        (previous, width) =>
                            previous.then(() => checkWarningLayout(width)),
                        Promise.resolve(),
                    );
                    await click(dismiss);
                    await check(
                        `!${dialogText}?.includes('${warning}')`,
                        'warning dismissed',
                    );
                } finally {
                    await resize(1280);
                }
                await button('Close');
                await button('View payment status');
                await modal('Processing');
                await absent(warning);
                await absent(proceed);
                await contains('Auto-renewal: off');
                await contains('125.00');
                await contains(confirm);
                assert.deepEqual(checkoutNavigations, []);
                const changed = { ...revised, autoRenew: true };

                emit(changed);
                await blocked();
                await release(changed);
                await review(changed);
                await button(confirm);
                await contains(proceed);
                emit(revised);
                await blocked();
                await release(revised);
                await review(revised);
                emit(original);
                await blocked();
                await release(original);
                await contains(proceed);
                await absent(warning);
                await absent(confirm);
                assert.deepEqual(checkoutNavigations, []);
            },
        );
        await t.test(
            'a different order with the same conditions gets its own warning',
            async () => {
                await openLive();
                emit(revised);
                await blocked();
                await release(revised);
                await review(revised);
                await click(dismiss);
                await absent(warning);
                const next = {
                    ...attempt,
                    requestId: crypto.randomUUID(),
                    orderId: crypto.randomUUID(),
                };
                const order = { ...revised, orderId: next.orderId };

                state.checkout = order;
                state.holdReads = false;
                await evaluate(`localStorage.setItem('${contextKey}', ${JSON.stringify(
                    JSON.stringify({ ...next, userId: undefined }),
                )});
                window.dispatchEvent(new StorageEvent('storage', { key: '${contextKey}' }))`);
                await contains(next.requestId);
                await review(order);
            },
        );
        await t.test(
            'mismatched checkout amount blocks auto redirect until confirmation',
            async () => {
                const order = {
                    ...snapshot,
                    autoRenew: true,
                    amount: 12500,
                    checkoutUrl: 'https://checkout.example/pay',
                };

                checkoutNavigations.length = 0;
                await go({
                    creation: order,
                    checkout: order,
                    keepCheckoutTerms: true,
                });
                await business();
                await plus();
                await agree();
                await button('OK');
                await modal('Processing');
                await contains('Payment conditions differ');
                await contains("If you don't agree, close this window without paying.");
                assert.equal(
                    await evaluate(
                        'document.body.textContent.includes("Continue payment")',
                    ),
                    false,
                );
                assert.equal(checkoutNavigations.length, 0);
                assert.equal((await saved()).orderId, pending.orderId);
                assert.equal((await saved()).confirmedPrice, 50);
                assert.equal('price' in state.posts[0], false);
                await button('Confirm payment conditions');
                await contains('Continue payment');
                assert.equal(checkoutNavigations.length, 0);
            },
        );
        await t.test(
            'YooKassa RUB amount requires confirmation of actual conditions',
            async () => {
                const order = {
                    ...snapshot,
                    provider: 'yookassa',
                    autoRenew: true,
                    currency: 'RUB',
                    amount: 500000,
                    checkoutUrl: 'https://yoo.example/approved',
                };

                checkoutNavigations.length = 0;
                await go({
                    creation: order,
                    checkout: order,
                    keepCheckoutTerms: true,
                });
                await business();
                await plus();
                await click('button[aria-label="Pay with YooKassa"]');
                await modal('Create payment');
                await click('dialog[open] input');
                await button('OK');
                await modal('Processing');
                await contains(
                    'You will be charged in rubles. Please check the amount before continuing.',
                );
                assert.equal(
                    await evaluate(
                        'document.body.textContent.includes("Payment conditions differ")',
                    ),
                    false,
                );
                assert.equal(
                    await evaluate('document.body.textContent.includes("Error!")'),
                    false,
                );
                await check(
                    `${dialogText}?.includes(new Intl.NumberFormat(undefined, {style:'currency', currency:'RUB'}).format(5000))`,
                    'actual ruble amount',
                );
                assert.equal(
                    await evaluate(
                        'document.body.textContent.includes("Continue payment")',
                    ),
                    false,
                );
                assert.equal(checkoutNavigations.length, 0);
                await button('Confirm payment conditions');
                await contains('Continue payment');
                assert.equal(checkoutNavigations.length, 0);
            },
        );
        await t.test(
            'YooKassa RUB with changed autoRenew keeps the red terms warning',
            async () => {
                const order = {
                    ...snapshot,
                    provider: 'yookassa',
                    autoRenew: false,
                    currency: 'RUB',
                    amount: 500000,
                    checkoutUrl: 'https://yoo.example/approved',
                };

                checkoutNavigations.length = 0;
                await go({
                    creation: order,
                    checkout: order,
                    keepCheckoutTerms: true,
                });
                await business();
                await plus();
                await click('button[aria-label="Pay with YooKassa"]');
                await modal('Create payment');
                await click('dialog[open] input');
                await button('OK');
                await modal('Processing');
                await contains('Payment conditions differ');
                await contains("If you don't agree, close this window without paying.");
                await contains('Auto-renewal: off');
                assert.equal(
                    await evaluate(
                        'document.body.textContent.includes("You will be charged in rubles")',
                    ),
                    false,
                );
                assert.equal(checkoutNavigations.length, 0);
                await button('Confirm payment conditions');
                await contains('Continue payment');
            },
        );
        await t.test(
            'autoRenew mismatch blocks Continue payment until confirmation',
            async () => {
                const order = {
                    ...snapshot,
                    autoRenew: false,
                    checkoutUrl: 'https://checkout.example/pay',
                };

                checkoutNavigations.length = 0;
                await go({
                    creation: order,
                    checkout: order,
                    keepCheckoutTerms: true,
                });
                await business();
                await plus();
                await agree();
                await button('OK');
                await modal('Processing');
                await contains('Auto-renewal: off');
                assert.equal(
                    await evaluate(
                        'document.body.textContent.includes("Continue payment")',
                    ),
                    false,
                );
                assert.equal(checkoutNavigations.length, 0);
                await button('Confirm payment conditions');
                await contains('Continue payment');
            },
        );
        await t.test(
            'malformed first history page keeps pagination to the next page',
            async () => {
                const broken = Array.from({ length: 10 }, (_, index) => ({
                    ...historyItem,
                    orderId: `bad-${index}`,
                    provider: '',
                    planName: '',
                    paidAt: 'not-a-date',
                    amount: 'nope',
                }));

                await go({
                    purchases: [
                        ...broken,
                        { ...historyItem, orderId: 'ok-11', planName: 'Daily' },
                    ],
                });
                await button('My payments');
                await check(`${rows}.length === 10`, 'malformed rows still listed');
                await click('[aria-label="Next page"]');
                await check(`${rows}.length === 1`, 'next valid page');
            },
        );
        await t.test(
            'GET amount change blocks Continue payment until confirmation',
            async () => {
                const created = {
                    ...snapshot,
                    autoRenew: true,
                    checkoutUrl: null,
                };

                checkoutNavigations.length = 0;
                await go({ creation: created, checkout: created });
                await business();
                await agree();
                await button('OK');
                await modal('Processing');
                state.checkout = {
                    ...created,
                    amount: 12500,
                    checkoutUrl: 'https://checkout.example/pay',
                };
                await button('Check status');
                await contains('Payment conditions differ');
                assert.equal(
                    await evaluate(
                        'document.body.textContent.includes("Continue payment")',
                    ),
                    false,
                );
                assert.equal(checkoutNavigations.length, 0);
                await button('Confirm payment conditions');
                await contains('Continue payment');
            },
        );
        await t.test(
            'SSE amount change blocks Continue payment until confirmation',
            async () => {
                const created = {
                    ...snapshot,
                    autoRenew: true,
                    checkoutUrl: 'https://checkout.example/pay',
                };

                checkoutNavigations.length = 0;
                await go(
                    {
                        checkout: created,
                    },
                    '',
                    { ...pending, autoRenew: true, confirmedPrice: 10 },
                );
                await modal('Processing');
                await contains('Continue payment');
                state.checkout = { ...created, amount: 12500 };
                state.events = `data: ${JSON.stringify(state.checkout)}\n\n`;
                await send('Page.reload');
                await modal('Processing');
                await contains('Payment conditions differ');
                assert.equal(
                    await evaluate(
                        'document.body.textContent.includes("Continue payment")',
                    ),
                    false,
                );
                assert.equal(checkoutNavigations.length, 0);
            },
        );
        await t.test(
            'restored order without confirmed price keeps the order and needs a click',
            async () => {
                const order = {
                    ...snapshot,
                    autoRenew: false,
                    checkoutUrl: 'https://checkout.example/pay',
                };

                checkoutNavigations.length = 0;
                await go({ checkout: order }, '', pending);
                await modal('Processing');
                await contains('Continue payment');
                assert.equal((await saved()).orderId, pending.orderId);
                assert.equal((await saved()).confirmedPrice, undefined);
                assert.equal(checkoutNavigations.length, 0);
            },
        );
        await t.test(
            'GET can restore matching amount without auto redirect',
            async () => {
                const created = {
                    ...snapshot,
                    autoRenew: true,
                    amount: 12500,
                    checkoutUrl: 'https://checkout.example/pay',
                };
                const verified = {
                    ...created,
                    amount: 1000,
                };

                checkoutNavigations.length = 0;
                await go({
                    creation: created,
                    checkout: verified,
                    keepCheckoutTerms: true,
                });
                await business();
                await agree();
                await button('OK');
                await contains('Continue payment');
                assert.equal(checkoutNavigations.length, 0);
                assert.equal(
                    await evaluate(
                        'document.body.textContent.includes("Confirm payment conditions")',
                    ),
                    false,
                );
            },
        );
        await t.test(
            'persisted amount mismatch stays blocked after the extra GET',
            async () => {
                const order = {
                    ...snapshot,
                    autoRenew: true,
                    amount: 12500,
                    checkoutUrl: 'https://checkout.example/pay',
                };

                checkoutNavigations.length = 0;
                await go({
                    creation: order,
                    checkout: order,
                    keepCheckoutTerms: true,
                });
                await business();
                await agree();
                await button('OK');
                await contains('Payment conditions differ');
                await waitFor(
                    () =>
                        state.reads.filter(path => path === `checkout/${pending.orderId}`)
                            .length >= 1,
                    'verification GET',
                );
                assert.equal(
                    await evaluate(
                        'document.body.textContent.includes("Continue payment")',
                    ),
                    false,
                );
                const reads = state.reads.filter(
                    path => path === `checkout/${pending.orderId}`,
                ).length;

                await new Promise(resolve => {
                    setTimeout(resolve, 1500);
                });
                assert.equal(
                    state.reads.filter(path => path === `checkout/${pending.orderId}`)
                        .length,
                    reads,
                );
            },
        );
        await t.test(
            'SSE autoRenew mismatch starts verification and blocks Continue',
            async () => {
                const created = {
                    ...snapshot,
                    autoRenew: true,
                    checkoutUrl: 'https://checkout.example/pay',
                };

                checkoutNavigations.length = 0;
                await go({ checkout: created }, '', {
                    ...pending,
                    autoRenew: true,
                    confirmedPrice: 10,
                });
                await modal('Processing');
                await contains('Continue payment');
                state.checkout = { ...created, autoRenew: false };
                state.events = `data: ${JSON.stringify(state.checkout)}\n\n`;
                await send('Page.reload');
                await modal('Processing');
                await contains('Auto-renewal: off');
                assert.equal(
                    await evaluate(
                        'document.body.textContent.includes("Continue payment")',
                    ),
                    false,
                );
            },
        );
        await t.test(
            'restored autoRenew false order keeps original terms and blocks a true response',
            async () => {
                const order = {
                    ...snapshot,
                    autoRenew: true,
                    checkoutUrl: 'https://checkout.example/pay',
                };

                checkoutNavigations.length = 0;
                await go({ checkout: order, keepCheckoutTerms: true }, '', {
                    ...pending,
                    confirmedPrice: 10,
                });
                await modal('Processing');
                await contains('Auto-renewal: on');
                assert.equal((await saved()).autoRenew, false);
                assert.equal(
                    await evaluate(
                        'document.body.textContent.includes("Continue payment")',
                    ),
                    false,
                );
                await button('Confirm payment conditions');
                await contains('Continue payment');
                assert.equal(checkoutNavigations.length, 0);
            },
        );
        await t.test(
            'retry of an old autoRenew false attempt keeps the original request',
            async () => {
                const lost = { ...pending, orderId: null, confirmedPrice: 10 };

                await go({ status: 0 }, '', lost);
                await contains('Could not confirm checkout creation');
                state.status = 202;
                state.creation = {
                    ...snapshot,
                    autoRenew: false,
                    checkoutUrl: null,
                };
                state.checkout = state.creation;
                await button('Retry same payment');
                await modal('Processing');
                assert.equal(state.posts[0].autoRenew, false);
                assert.equal((await saved()).autoRenew, false);
                assert.equal((await saved()).requestId, pending.requestId);
            },
        );
        await t.test(
            'succeeded checkout is processed even when autoRenew differs',
            async () => {
                await go(
                    {
                        checkout: {
                            ...snapshot,
                            autoRenew: false,
                            amount: 12500,
                            status: 'succeeded',
                        },
                    },
                    '',
                    { ...pending, autoRenew: true, confirmedPrice: 10 },
                );
                await modal('Success');
                assert.equal(state.posts.length, 0);
            },
        );
        await t.test(
            'simultaneous amount and autoRenew mismatch shows one confirmation',
            async () => {
                const order = {
                    ...snapshot,
                    autoRenew: false,
                    amount: 12500,
                    checkoutUrl: 'https://checkout.example/pay',
                };

                checkoutNavigations.length = 0;
                await go({
                    creation: order,
                    checkout: order,
                    keepCheckoutTerms: true,
                });
                await business();
                await agree();
                await button('OK');
                await contains('Payment conditions differ');
                await contains('Auto-renewal: off');
                assert.equal(
                    await evaluate(
                        '[...document.querySelectorAll("dialog[open] button")].filter(el => el.textContent.trim() === "Confirm payment conditions").length',
                    ),
                    1,
                );
                assert.equal(
                    await evaluate('document.querySelectorAll("dialog[open]").length'),
                    1,
                );
                assert.equal(checkoutNavigations.length, 0);
            },
        );
        await t.test(
            'fully unusable first history page still paginates to a valid page',
            async () => {
                const broken = Array.from({ length: 10 }, () => ({ broken: true }));

                await go({
                    purchases: [
                        ...broken,
                        { ...historyItem, orderId: 'ok-11', planName: 'Daily' },
                    ],
                });
                await button('My payments');
                await contains('Some payments could not be displayed');
                assert.equal(
                    await evaluate(
                        'document.body.textContent.includes("No payment history")',
                    ),
                    false,
                );
                assert.equal(await evaluate(`${rows}.length`), 1);
                await click('[aria-label="Next page"]');
                await contains('Daily');
                await check(`${rows}.length === 1`, 'valid page after unusable rows');
            },
        );
        await t.test(
            'unusable middle history page does not roll back or loop',
            async () => {
                const good = index => ({
                    ...historyItem,
                    orderId: `ok-${index}`,
                    planName: 'Daily',
                    paidAt: `2026-01-${String(index + 1).padStart(2, '0')}T00:00:00Z`,
                });

                await go({
                    purchases: [
                        ...Array.from({ length: 10 }, (_, index) => good(index)),
                        ...Array.from({ length: 10 }, () => ({ broken: true })),
                        good(20),
                    ],
                });
                await button('My payments');
                await check(`${rows}.length === 10`, 'first valid page');
                await click('[aria-label="Next page"]');
                await contains('Some payments could not be displayed');
                await check(`${currentPage} === "2"`, 'stayed on unusable page');
                const reads = state.pages.filter(row => row.path === 'purchases').length;

                await new Promise(resolve => {
                    setTimeout(resolve, 1500);
                });
                assert.equal(await evaluate(currentPage), '2');
                assert.equal(
                    state.pages.filter(row => row.path === 'purchases').length,
                    reads,
                );
                await click('[aria-label="Next page"]');
                await check(
                    `${currentPage} === "3" && ${rows}.length === 1`,
                    'last page',
                );
            },
        );
        await t.test(
            'page size 100 keeps the page when the next-page probe fails',
            async () => {
                await go({
                    purchases: Array.from({ length: 100 }, (_, index) => ({
                        ...historyItem,
                        orderId: `row-${index}`,
                    })),
                    failPurchaseProbe: true,
                });
                await button('My payments');
                await click('[aria-label="Items per page"]');
                await click('[role=option]:nth-child(5)');
                await check(
                    'document.querySelectorAll("tbody tr").length===100',
                    'large page after probe error',
                );
                assert.equal(
                    await evaluate(
                        'document.querySelector("[aria-label^=Next]")?.disabled',
                    ),
                    false,
                );
            },
        );
        await t.test(
            'a truly empty last history page returns to the previous page',
            async () => {
                await go({
                    purchases: Array.from({ length: 10 }, (_, index) => ({
                        ...historyItem,
                        orderId: `only-${index}`,
                    })),
                });
                await button('My payments');
                await check(`${rows}.length === 10`, 'single full page');
                assert.equal(
                    await evaluate(
                        'document.querySelector("[aria-label^=Next]")?.disabled',
                    ),
                    true,
                );
            },
        );
        await t.test(
            'approved URL from the initial confirmed POST redirects once',
            async () => {
                const order = {
                    ...snapshot,
                    amount: 5000,
                    autoRenew: true,
                    checkoutUrl: 'https://checkout.example/pay',
                };

                checkoutNavigations.length = 0;
                checkoutSavedAtNav = null;
                await go({ creation: order, checkout: order });
                await business();
                await plus();
                await agree();
                await evaluate(`(() => {
                    const original = Storage.prototype.setItem;
                    Storage.prototype.setItem = function setItem(key, value) {
                        original.call(this, key, value);
                        if (key === ${JSON.stringify(contextKey)})
                            console.log('CHECKOUT_SAVED', value);
                    };
                })()`);
                await button('OK');
                await waitFor(() => state.posts.length === 1, 'checkout created');
                assert.equal(state.posts[0].autoRenew, true);
                assert.equal(state.posts[0].provider, 'stripe');
                assert.equal(state.posts[0].planId, 2);
                assert.equal('price' in state.posts[0], false);
                await waitFor(
                    () => checkoutSavedAtNav?.orderId === pending.orderId,
                    'orderId saved before redirect',
                );
                assert.equal(checkoutSavedAtNav?.confirmedPrice, 50);
                await waitFor(
                    () => checkoutNavigations[0] === 'https://checkout.example/pay',
                    'exact Stripe checkout URL',
                );
                assert.deepEqual(checkoutNavigations, ['https://checkout.example/pay']);
                await waitFor(
                    () => evaluate('location.href === "https://checkout.example/pay"'),
                    'landed on intercepted checkout URL',
                );
                assert.equal(checkoutNavigations.length, 1);
            },
        );
        const openProviderReturn = async (seed = {}, context = pending, options = {}) => {
            eventStream?.end();
            eventStream = undefined;
            reset();
            Object.assign(state, seed);
            generation += 1;
            const handoff = options.handoff !== false && context?.orderId;
            const { identifier } = await send('Page.addScriptToEvaluateOnNewDocument', {
                source: `
 window.generation=${generation};
 localStorage.removeItem('${handoffKey}');
 localStorage.setItem('${contextKey}',${JSON.stringify(
                    JSON.stringify({ ...context, userId: undefined }),
                )});
 ${
     handoff
         ? `localStorage.setItem('${handoffKey}',${JSON.stringify(
               JSON.stringify({
                   orderId: context.orderId,
                   requestId: context.requestId,
               }),
           )});`
         : ''
 }
 ${
     options.fastHint
         ? 'const timeout=window.setTimeout;window.setTimeout=(fn,ms,...args)=>timeout(fn,ms===30000?20:ms,...args);'
         : ''
 }
 `,
            });

            await send('Page.navigate', {
                url: `${origin}/payments/success?session_id=cs_test&orderId=forged`,
            });
            await check(
                `window.generation===${generation} && location.pathname==='/profile/${account.username}' && location.search===''`,
                'My Profile after payment success return',
            );
            await send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
            assert.equal(
                await evaluate(
                    `document.querySelector('nav[aria-label="Main navigation"] a[href="/profile/${account.username}"]')?.getAttribute('aria-current')`,
                ),
                'page',
            );
        };
        const noSuccess = () =>
            check(
                'document.querySelector("dialog[open] h2")?.textContent!=="Success"',
                'no Success',
            );
        const noModal = () =>
            check('!document.querySelector("dialog[open]")', 'no modal');
        const noViewStatus = () =>
            check(
                '![...document.querySelectorAll("button")].some(el=>el.textContent.trim()==="View payment status")',
                'no View payment status',
            );

        await t.test(
            'provider return via /payments/success opens My Profile and keeps checkout sync',
            async () => {
                const checkoutNavBefore = checkoutNavigations.length;

                await openProviderReturn({
                    checkout: { ...snapshot, status: 'succeeded' },
                    subscription: active,
                });
                assert.deepEqual(await saved(), pending);
                assert.equal(state.posts.length, 0);
                assert.equal(checkoutNavigations.length, checkoutNavBefore);
                await waitFor(
                    () =>
                        state.reads.includes(`checkout/${pending.orderId}`) ||
                        state.reads.includes('events'),
                    'checkout monitoring resumed on My Profile',
                );
                await modal('Success');
                assert.equal(
                    await evaluate(
                        'document.body.textContent.includes("Continue payment") || document.body.textContent.includes("Check status") || document.body.textContent.includes("Back to payment")',
                    ),
                    false,
                );
                await button('OK');
                await waitFor(
                    async () => !(await saved()),
                    'acknowledged after profile return',
                );
                assert.equal(
                    await evaluate(`location.pathname==='/profile/${account.username}'`),
                    true,
                );
                await send('Page.navigate', {
                    url: `${origin}/profile/settings?part=account`,
                });
                await check(
                    `document.querySelector('main h1')?.textContent==='Profile Settings'`,
                    'Account Management',
                );
                await noSuccess();
            },
        );
        await t.test(
            'delayed succeeded status opens Success on My Profile without reload',
            async () => {
                await openProviderReturn({
                    checkout: { ...snapshot, status: 'pending' },
                });
                await waitFor(
                    () =>
                        state.reads.includes(`checkout/${pending.orderId}`) ||
                        state.reads.includes('events'),
                    'pending checkout monitoring on My Profile',
                );
                await modal('Processing payment...');
                await contains('Please wait while we confirm your payment.');
                await noSuccess();
                await noViewStatus();
                paid();
                await pageshow();
                await waitFor(
                    () =>
                        state.reads.filter(path => path === `checkout/${pending.orderId}`)
                            .length >= 2,
                    'succeeded checkout reconciled on My Profile',
                );
                await modal('Success');
                await contains('Payment was successful!');
            },
        );
        await t.test(
            'closing processing on My Profile keeps tracking and later opens Success',
            async () => {
                await openProviderReturn({
                    checkout: { ...snapshot, status: 'pending' },
                });
                await modal('Processing payment...');
                await click('dialog[open] button[aria-label="Close"]');
                await noModal();
                await noViewStatus();
                assert.deepEqual(await saved(), pending);
                await pageshow();
                await noModal();
                paid();
                await pageshow();
                await modal('Success');
            },
        );
        await t.test(
            'closing Success before sync acknowledges after it completes',
            async () => {
                await openProviderReturn({
                    checkout: { ...snapshot, status: 'succeeded' },
                    subscription: active,
                    delayMe: 2000,
                });
                await modal('Success');
                await check(
                    '!!document.querySelector("dialog[open] button:disabled")',
                    'sync busy',
                );
                await click('dialog[open] button[aria-label="Close"]');
                assert.deepEqual(await saved(), pending);
                await waitFor(
                    async () => !(await saved()),
                    'acknowledged after delayed sync',
                    Date.now() + 15000,
                );
                await noModal();
            },
        );
        await t.test(
            'sync error on My Profile keeps Retry after closing Success',
            async () => {
                await openProviderReturn({
                    checkout: { ...snapshot, status: 'pending' },
                });
                await modal('Processing payment...');
                meStatus = 503;
                try {
                    paid();
                    await pageshow();
                    await modal('Success');
                    await contains('Could not update account data');
                    await click('dialog[open] button[aria-label="Close"]');
                    await modal('Success');
                    meStatus = 200;
                    await click('dialog[open] [role=alert] button');
                    await waitFor(
                        async () => !(await saved()),
                        'acknowledged after retry',
                    );
                } finally {
                    meStatus = 200;
                }
            },
        );
        await t.test(
            'pending checkout without provider handoff does not open processing',
            async () => {
                await openProviderReturn(
                    { checkout: { ...snapshot, status: 'pending' } },
                    pending,
                    { handoff: false },
                );
                await waitFor(
                    () =>
                        state.reads.includes(`checkout/${pending.orderId}`) ||
                        state.reads.includes('events'),
                    'restored pending checkout without handoff',
                );
                await noModal();
                await noSuccess();
            },
        );
        await t.test('failed payment on My Profile does not open Success', async () => {
            await openProviderReturn({
                checkout: { ...snapshot, status: 'pending' },
            });
            await modal('Processing payment...');
            state.checkout = { ...snapshot, status: 'failed' };
            await pageshow();
            await noSuccess();
            await waitFor(
                () =>
                    evaluate(
                        'document.querySelector("dialog[open] h2")?.textContent!=="Processing payment..."',
                    ),
                'processing closed after failure',
            );
            assert.deepEqual(await saved(), pending);
        });
        await t.test('canceled payment on My Profile does not open Success', async () => {
            await openProviderReturn({
                checkout: { ...snapshot, status: 'pending' },
            });
            await modal('Processing payment...');
            state.checkout = { ...snapshot, status: 'canceled' };
            await pageshow();
            await noSuccess();
            await waitFor(
                () =>
                    evaluate(
                        'document.querySelector("dialog[open] h2")?.textContent!=="Processing payment..."',
                    ),
                'processing closed after cancellation',
            );
        });
        await t.test(
            'slow confirmation updates the waiting copy without failing the payment',
            async () => {
                await openProviderReturn(
                    { checkout: { ...snapshot, status: 'pending' } },
                    pending,
                    { fastHint: true },
                );
                await modal('Processing payment...');
                await contains(
                    'Payment confirmation is taking longer than usual. You can close this window. We will continue checking your payment status.',
                );
                assert.deepEqual(await saved(), pending);
                await noSuccess();
            },
        );
        await t.test(
            'closing Success on My Profile with the dialog control acknowledges once',
            async () => {
                await openProviderReturn({
                    checkout: { ...snapshot, status: 'succeeded' },
                    subscription: active,
                });
                await modal('Success');
                await waitFor(
                    () =>
                        evaluate(
                            '!document.querySelector("dialog[open] button:disabled")',
                        ),
                    'sync done',
                );
                await click('dialog[open] button[aria-label="Close"]');
                await waitFor(async () => !(await saved()), 'acknowledged via close');
                assert.equal(
                    await evaluate(`location.pathname==='/profile/${account.username}'`),
                    true,
                );
                await send('Page.reload');
                await check('!window.generation', 'reloaded');
                await noSuccess();
                assert.equal(await saved(), null);
            },
        );
        await t.test(
            'unacknowledged Success remains available in Account Management',
            async () => {
                await openProviderReturn({
                    checkout: { ...snapshot, status: 'succeeded' },
                    subscription: active,
                });
                await modal('Success');
                await send('Page.navigate', {
                    url: `${origin}/profile/settings?part=account`,
                });
                await check(
                    `document.querySelector('main h1')?.textContent==='Profile Settings'`,
                    'Account Management',
                );
                await modal('Success');
                await button('OK');
                await waitFor(async () => !(await saved()), 'acknowledged in settings');
            },
        );
        await t.test('foreign profile does not show payment Success', async () => {
            await openProviderReturn({
                checkout: { ...snapshot, status: 'succeeded' },
                subscription: active,
            });
            await modal('Success');
            await send('Page.navigate', {
                url: `${origin}/profile/other-user`,
            });
            await check(`location.pathname==='/profile/other-user'`, 'foreign profile');
            await noSuccess();
            await noModal();
            assert.deepEqual(await saved(), pending);
        });
        await t.test(
            'direct /payments/success without checkout still opens My Profile',
            async () => {
                eventStream?.end();
                eventStream = undefined;
                reset();
                generation += 1;
                const { identifier } = await send(
                    'Page.addScriptToEvaluateOnNewDocument',
                    {
                        source: `
 window.generation=${generation};
 localStorage.removeItem('${contextKey}');
 localStorage.removeItem('${handoffKey}');
 `,
                    },
                );

                await send('Page.navigate', {
                    url: `${origin}/payments/success`,
                });
                await check(
                    `window.generation===${generation} && location.pathname==='/profile/${account.username}'`,
                    'My Profile without active payment',
                );
                await send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
                assert.equal(await saved(), null);
                await noSuccess();
            },
        );
        await t.test(
            'guest /payments/success follows ProfileRedirect to home',
            async () => {
                const previous = me;

                me = null;
                meStatus = 401;
                try {
                    await send('Page.navigate', {
                        url: `${origin}/payments/success?payment=success`,
                    });
                    await check(
                        `location.pathname==='/' || location.pathname==='/sign-in'`,
                        'guest redirect after payment success return',
                    );
                } finally {
                    me = previous;
                    meStatus = 200;
                }
            },
        );
        const cancelPath =
            '/payments/cancel?session_id=cs_test&orderId=forged&payment=success';
        const handoff = { orderId: pending.orderId, requestId: pending.requestId };
        const readMarker = () =>
            evaluate(`JSON.parse(localStorage.getItem('${handoffKey}'))`);
        const setMarker = value =>
            evaluate(
                `localStorage.setItem('${handoffKey}', ${JSON.stringify(
                    JSON.stringify(value),
                )})`,
            );
        const openCancel = async (path = cancelPath) => {
            await evaluate('window.generation = -1');
            await send('Page.navigate', { url: origin + path });
            await check(
                `!window.generation && location.pathname==='/profile/settings' && location.search==='?part=account' && !!document.querySelector('input[value="PERSONAL"]')`,
                'Account Management loaded after payment cancel return',
            );
        };
        const restoredProfile = async () => {
            await check(
                `location.pathname==='/profile/${account.username}' &&
                document.querySelector('nav a[href="/profile/${account.username}"][aria-current="page"]') &&
                performance.getEntriesByType('resource').some(r => r.name.endsWith('/billing/checkout/${pending.orderId}'))`,
                'profile loaded and checkout GET completed',
            );
            await send('Runtime.evaluate', {
                expression:
                    'new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))',
                awaitPromise: true,
            });
        };

        await t.test(
            'cancel redirect drops provider parameters and uses a temporary redirect',
            async () => {
                const response = await fetch(origin + cancelPath, { redirect: 'manual' });

                assert.equal(response.status, 307);
                assert.equal(
                    response.headers.get('location'),
                    '/profile/settings?part=account&paymentReturn=cancel',
                );
            },
        );
        await t.test(
            'cancel clears only the matching handoff and preserves the order on My Profile',
            async () => {
                await go({ checkout: original }, '', pending);
                await contains(proceed);
                await setMarker(handoff);
                await evaluate(
                    `localStorage.setItem('${handoffKey}-other', 'untouched')`,
                );
                await send('Page.reload');
                await check('!window.generation', 'ordinary settings reload');
                await contains(proceed);
                assert.deepEqual(await readMarker(), handoff);
                const before = checkoutNavigations.length;

                await openCancel();
                await modal('Processing');
                await contains(proceed);
                await contains('Check status');
                await check(
                    `${dialogText}.includes(new Intl.NumberFormat(undefined, {style:'currency',currency:'USD'}).format(10))`,
                    'restored amount',
                );
                assert.deepEqual(await saved(), pending);
                assert.equal(await readMarker(), null);
                assert.equal(
                    await evaluate(`localStorage.getItem('${handoffKey}-other')`),
                    'untouched',
                );
                assert.equal(state.posts.length, 0);
                assert.equal(checkoutNavigations.length, before);
                await send('Page.navigate', {
                    url: `${origin}/profile/${account.username}`,
                });
                await restoredProfile();
                assert.equal(
                    await evaluate('!!document.querySelector("dialog[open]")'),
                    false,
                );
                assert.deepEqual(await saved(), pending);
            },
        );
        await t.test(
            'Continue payment after cancel reuses checkout, restores the handoff and supports Success',
            async () => {
                await go({ checkout: original }, '', pending);
                await contains(proceed);
                await setMarker(handoff);
                await openCancel();
                await contains(proceed);
                assert.equal(await readMarker(), null);
                checkoutNavigations.length = 0;
                await button(proceed);
                await check(
                    `location.href === '${original.checkoutUrl}'`,
                    'continued existing checkout',
                );
                assert.deepEqual(checkoutNavigations, [original.checkoutUrl]);
                await send('Page.navigate', { url: `${origin}/payments/success` });
                await modal('Processing payment...');
                assert.deepEqual(await readMarker(), handoff);
                assert.deepEqual(await saved(), pending);
                paid();
                await pageshow();
                await modal('Success');
                await button('OK');
                await waitFor(
                    async () => !(await saved()),
                    'acknowledged resumed checkout',
                );
                assert.equal(state.posts.length, 0);
            },
        );
        await t.test(
            'cancel keeps a different handoff and only the API can confirm cancellation',
            async () => {
                const other = { ...handoff, requestId: crypto.randomUUID() };

                await go({ checkout: original }, '', pending);
                await contains(proceed);
                await setMarker(other);
                state.checkout = { ...snapshot, status: 'canceled' };
                await openCancel();
                await modal('Payment canceled');
                await contains('Your payment was canceled.');
                assert.deepEqual(await readMarker(), other);
            },
        );
        await t.test(
            'direct /payments/cancel without an order leaves Account Management and other markers intact',
            async () => {
                await go();
                await contains('Account type:');
                await setMarker(handoff);
                await openCancel('/payments/cancel');
                assert.equal(await saved(), null);
                assert.deepEqual(await readMarker(), handoff);
                assert.equal(
                    await evaluate('!!document.querySelector("dialog[open]")'),
                    false,
                );
                assert.equal(
                    state.reads.some(path => path.startsWith('checkout/')),
                    false,
                );
                assert.equal(state.posts.length, 0);
            },
        );
        await t.test(
            'guest /payments/cancel follows the protected-page redirect',
            async () => {
                me = null;
                meStatus = 401;
                try {
                    await send('Page.navigate', { url: origin + cancelPath });
                    await check(
                        "location.pathname==='/sign-in'",
                        'guest redirect after cancel',
                    );
                } finally {
                    me = account;
                    meStatus = 200;
                }
            },
        );

        const pendingMessage = 'Payment is still pending. You can continue your payment.';
        const pendingWithoutLink = 'Payment is still pending. Please check again later.';
        const checkError = 'Could not check payment status. Please try again.';
        const checkBusy = async () => {
            await heldRead();
            await contains('Checking status...');
            await check(
                `(() => {
                const spinner = document.querySelector('dialog[open] button[aria-busy="true"]:disabled span[aria-hidden="true"]');
                return spinner?.offsetWidth === 16 && getComputedStyle(spinner).animationName !== 'none';
            })()`,
                'animated spinner in disabled status button',
            );
        };
        const dimensions = () =>
            evaluate(`(() => {
            const dialog = document.querySelector('dialog[open]');
            const items = [dialog, ...dialog.querySelectorAll('button, p')];
            if (items.some(el => el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)) return null;
            return [dialog.offsetHeight, ...[...dialog.querySelectorAll('button')].map(el => [el.offsetLeft, el.offsetTop, el.offsetWidth, el.offsetHeight])];
        })()`);

        const checkLayout = async width => {
            await resize(width);
            try {
                await openLive();
                await check("document.fonts.status==='loaded'", 'fonts loaded');
                const layout = await dimensions();

                assert.ok(layout, 'no overflowing controls');
                const [, , resumeButton, statusButton] = layout;

                if (width === 1280)
                    assert.equal(resumeButton[1], statusButton[1], 'actions on one row');
                else assert.ok(resumeButton[1] + resumeButton[3] <= statusButton[1]);
                await button('Check status');
                await checkBusy();
                assert.deepEqual(await dimensions(), layout);
                await evaluate(
                    `document.querySelector('dialog[open] button[aria-busy="true"]').click()`,
                );
                await pageshow();
                await release(original);
                await contains(pendingMessage);
                assert.deepEqual(await dimensions(), layout);
                assert.equal(
                    state.reads.filter(path => path.startsWith('checkout/')).length,
                    2,
                );
                await screenshot(`check-status-${width}`);
                await button('Check status');
                await checkBusy();
                await absent(pendingMessage);
                await release(original);
                await contains(pendingMessage);
            } finally {
                await resize(1280);
            }
        };

        await t.test(
            'Check status coalesces clicks and background reads without moving buttons',
            () => checkLayout(1280),
        );
        await t.test('Check status stays usable at 375px', () => checkLayout(375));
        await t.test('Check status stays usable at 320px', () => checkLayout(320));
        await t.test(
            'manual checks report queued and reconciliation, background changes clear feedback',
            async () => {
                await go({ checkout: { ...snapshot, status: 'queued' } }, '', pending);
                await contains('Preparing your payment');
                await button('Check status');
                await contains('Your payment is being prepared. Please wait.');
                state.checkout = { ...snapshot, status: 'reconciliation_required' };
                await button('Check status');
                await contains('Payment verification is still in progress.');
                await absent('Your payment is being prepared.');
                assert.equal(
                    await evaluate(
                        'document.querySelector("dialog[open] [role=alert]")===null',
                    ),
                    true,
                );
                state.checkout = original;
                await pageshow();
                await contains(proceed);
                await absent('Payment verification is still in progress.');
                await absent('Payment is still pending');
            },
        );
        await t.test(
            'manual check only offers to continue with a verified link',
            async () => {
                await go({}, '', pending);
                await contains('could not be opened safely');
                await button('Check status');
                await contains(pendingWithoutLink);
                await absent(proceed);
            },
        );
        await t.test('terminal SSE wins over the delayed manual GET', async () => {
            await openLive();
            await button('Check status');
            await checkBusy();
            paid();
            emit(state.checkout);
            await modal('Success');
            await release(original);
            await check(
                '!!document.querySelector("dialog[open] button:not([aria-label]):enabled")',
                'sync completed',
            );
            await modal('Success');
            await absent('Payment is still pending');
        });
        await t.test(
            'manual check reports a network error and HTTP 503 once, then recovers',
            async () => {
                await go({ checkout: snapshot }, '', pending);
                await contains('Payment is being processed');
                state.failCheckout = true;
                await button('Check status');
                await contains(checkError);
                assert.deepEqual(await saved(), pending);
                state.failCheckout = false;
                state.holdReads = true;
                await button('Check status');
                await checkBusy();
                await absent('Could not check payment status');
                await release({}, 503);
                await contains(checkError);
                assert.equal(
                    await evaluate(
                        'document.querySelectorAll("dialog[open] [role=alert]").length',
                    ),
                    1,
                );
                await button('Check status');
                await checkBusy();
                await release(snapshot);
                await contains(pendingWithoutLink);
                await absent(checkError);
                assert.deepEqual(await saved(), pending);
            },
        );
        await t.test(
            'background reads do not trigger manual progress or feedback',
            async () => {
                await openLive();
                await pageshow();
                await heldRead();
                await contains('Check status');
                await absent('Checking status');
                await release({ ...original, status: 'reconciliation_required' });
                await contains('Verifying your payment');
                await absent('Payment verification is still in progress.');
            },
        );
        await t.test(
            'closing during a manual check drops feedback even after the response arrives',
            async () => {
                await openLive();
                await button('Check status');
                await checkBusy();
                await click('dialog[open] button[aria-label="Close"]');
                await noModal();
                await button('View payment status');
                await modal('Processing');
                await contains('Check status');
                await release({ ...original, status: 'reconciliation_required' });
                await contains('Verifying your payment');
                await absent('Payment verification is still in progress.');
                await absent('Checking status');
            },
        );
        await t.test(
            'changing users while checking ignores the old manual response',
            async () => {
                await openLive();
                await button('Check status');
                await checkBusy();
                me = { ...account, userId: 'new-owner' };
                try {
                    await nextSessionRead();
                    await noModal();
                    await release({ ...snapshot, status: 'succeeded' });
                    await business();
                    await agree();
                    await modal('Create payment');
                    await absent('Checking status');
                    assert.deepEqual(await saved(), attempt);
                    assert.equal(state.posts.length, 0);
                } finally {
                    me = account;
                }
            },
        );
        const resultUrl = `${origin}/payments/result?orderId=forged&session_id=bad&status=succeeded&provider=stripe`;
        const accountUrl = `${origin}/profile/settings?part=account`;
        const goAccount = 'Go to Account Management';
        const processing = 'Please wait while we confirm your payment.';
        const resultReads = () =>
            state.reads.filter(path => path.startsWith('checkout/'));
        const resultErrors = [];

        on('Runtime.exceptionThrown', ({ exceptionDetails }) => {
            resultErrors.push(
                exceptionDetails.exception?.description ?? exceptionDetails.text,
            );
        });

        const openResult = async (seed = {}, context = pending, fast = false) => {
            eventStream?.end();
            eventStream = undefined;
            reset();
            Object.assign(state, { checkout: original }, seed);
            generation += 1;
            const raw = typeof context === 'string' ? context : JSON.stringify(context);
            const { identifier } = await send('Page.addScriptToEvaluateOnNewDocument', {
                source: `
                window.generation=${generation};
                localStorage.removeItem('${handoffKey}');
                localStorage.removeItem('${contextKey}');
                if (${Boolean(
                    context,
                )}) localStorage.setItem('${contextKey}',${JSON.stringify(raw)});
                if (${Boolean(
                    context?.orderId,
                )}) localStorage.setItem('${handoffKey}',${JSON.stringify(
                    JSON.stringify(handoff),
                )});
                ${
                    fast
                        ? 'const timeout=window.setTimeout;window.setTimeout=(fn,ms,...args)=>timeout(fn,ms===30000?40:ms,...args);'
                        : ''
                }
                `,
            });

            await send('Page.navigate', { url: resultUrl });
            await check(`window.generation===${generation}`, 'payment result document');
            await send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
        };
        const atAccount = () =>
            check(
                `location.href==='${accountUrl}' && !!document.querySelector('input[value="PERSONAL"]')`,
                'account loaded',
            );
        const resultSuccess = async () => {
            await modal('Success');
            await check(
                `location.href==='${origin}/profile/${account.username}'`,
                'own profile without provider parameters',
            );
            await contains('Payment was successful!');
            await button('OK');
            await waitFor(async () => !(await saved()), 'payment acknowledged once');
            assert.equal(state.posts.length, 0);
        };

        await t.test(
            'universal return serves a production page and restores a YooKassa payment',
            async () => {
                assert.equal(
                    (await fetch(resultUrl, { redirect: 'manual' })).status,
                    200,
                );
                const order = {
                    ...snapshot,
                    provider: 'yookassa',
                    amount: 8100,
                    currency: 'RUB',
                    status: 'succeeded',
                };

                await openResult(
                    { checkout: order, subscription: active },
                    { ...pending, provider: 'yookassa', paymentMethodId: 2 },
                );
                await resultSuccess();
                assert.ok(state.meSeen >= 2);
                assert.deepEqual(resultReads(), [`checkout/${pending.orderId}`]);
                await send('Page.navigate', { url: resultUrl });
                await atAccount();
                await noModal();
                assert.equal(resultReads().length, 1);
            },
        );
        await t.test(
            'Stripe pending survives reload and transitions to Success after SSE during GET',
            async () => {
                await openResult({ liveEvents: true });
                await contains(processing);
                await waitFor(() => eventStream, 'initial event stream');
                eventStream.end();
                eventStream = undefined;
                state.holdReads = true;
                await send('Page.reload');
                await heldRead();
                await waitFor(() => eventStream, 'reopened event stream');
                await contains(processing);
                assert.deepEqual(
                    resultReads(),
                    Array(2).fill(`checkout/${pending.orderId}`),
                );
                paid();
                emit(state.checkout);
                await modal('Success');
                await release(original);
                await resultSuccess();
            },
        );
        const unsuccessful = async (status, title) => {
            await openResult({ checkout: { ...snapshot, status } });
            await atAccount();
            await modal(title);
            assert.deepEqual(await saved(), pending);
            await button('Back to payment');
            await waitFor(async () => !(await saved()), 'dismissed result');
            assert.equal(state.posts.length, 0);
        };

        await t.test('failed universal return opens Error', () =>
            unsuccessful('failed', 'Error'),
        );
        await t.test('canceled universal return opens Payment canceled', () =>
            unsuccessful('canceled', 'Payment canceled'),
        );
        await t.test(
            'queued and reconciliation use the existing monitor, with no checkout POST',
            async () => {
                await openResult({ checkout: { ...snapshot, status: 'queued' } });
                await contains('Your payment is being prepared. Please wait.');
                state.checkout = { ...snapshot, status: 'reconciliation_required' };
                await pageshow();
                await contains(
                    'We are verifying your payment. Please do not start another payment.',
                );
                await button(goAccount);
                await atAccount();
                await modal('Processing');
                await absent(proceed);
                assert.equal(state.posts.length, 0);
            },
        );
        await t.test(
            'slow return on mobile allows manual status check and leaving without losing checkout',
            async () => {
                await resize(320);
                try {
                    await openResult({ liveEvents: true }, pending, true);
                    await contains('Payment confirmation is taking longer than usual.');
                    await waitFor(() => eventStream, 'result stream');
                    await screenshot('result-mobile');
                    state.holdReads = true;
                    await button('Check status');
                    await heldRead();
                    await contains('Checking status...');
                    await release(original);
                    await contains(pendingWithoutLink);
                    state.holdReads = false;
                    await button(goAccount);
                    await atAccount();
                    await modal('Processing');
                    await contains(proceed);
                    await contains('Check status');
                    assert.equal(await readMarker(), null);
                    assert.deepEqual(await saved(), pending);
                    paid();
                    emit(state.checkout);
                    await modal('Success');
                    await button('OK');
                    await waitFor(
                        async () => !(await saved()),
                        'acknowledged in settings',
                    );
                    assert.equal(await evaluate('location.href'), accountUrl);
                    assert.equal(state.posts.length, 0);
                } finally {
                    await resize(1280);
                }
            },
        );
        const noOrder = async context => {
            await openResult({}, context);
            await atAccount();
            await noModal();
            assert.deepEqual(resultReads(), []);
            assert.equal(state.posts.length, 0);
        };

        await t.test('forged success without a checkout is ignored', () => noOrder(null));
        await t.test('invalid storage cannot start a status request', () =>
            noOrder('{invalid'),
        );
        await t.test('foreign checkout is ignored', () =>
            noOrder({ ...pending, userId: 'another' }),
        );
        await t.test('missing orderId preserves manual recovery', async () => {
            const incomplete = { ...pending, orderId: null };

            await noOrder(incomplete);
            await contains('Retry same payment');
            assert.deepEqual(await saved(), incomplete);
        });
        await t.test('guest is redirected to login and retains checkout', async () => {
            meStatus = 401;
            try {
                await openResult();
                await check("location.pathname==='/sign-in'", 'login page');
                assert.deepEqual(await saved(), pending);
                assert.deepEqual(resultReads(), []);
            } finally {
                meStatus = 200;
            }
        });
        await t.test('session error is retryable before checkout recovery', async () => {
            meStatus = 503;
            try {
                await openResult();
                await contains('Failed to load profile.');
                assert.deepEqual(resultReads(), []);
                meStatus = 200;
                await button('Retry');
                await contains(processing);
                await waitFor(() => resultReads().length, 'checkout restored');
            } finally {
                meStatus = 200;
            }
        });
        await t.test(
            'status errors keep the order and Retry can confirm Stripe success',
            async () => {
                await openResult({ holdReads: true, liveEvents: true });
                await release({}, 503);
                await contains('Could not check your payment status. Please try again.');
                await contains(goAccount);
                assert.deepEqual(await saved(), pending);
                await button('Retry');
                await heldRead();
                paid();
                await release(state.checkout);
                await resultSuccess();
            },
        );
        await t.test(
            'offline result resumes on reconnect without a new order',
            async () => {
                await openResult({ liveEvents: true });
                await waitFor(() => eventStream, 'result stream');
                await contains(processing);
                await evaluate("window.dispatchEvent(new Event('offline'))");
                await contains(
                    'You are offline. Payment status will update when you reconnect.',
                );
                await contains('Retry');
                state.checkout = { ...snapshot, status: 'reconciliation_required' };
                await evaluate("window.dispatchEvent(new Event('online'))");
                await contains(
                    'We are verifying your payment. Please do not start another payment.',
                );
                assert.equal(state.posts.length, 0);
            },
        );
        await t.test(
            'logout while checking the result ignores a late success',
            async () => {
                await openResult({ holdReads: true });
                await heldRead();
                await click(
                    'nav[aria-label="Main navigation"] button[aria-haspopup="dialog"]',
                );
                me = null;
                try {
                    await button('Yes');
                    await check("location.pathname==='/sign-in'", 'signed out');
                    await release({ ...snapshot, status: 'succeeded' });
                    await noModal();
                    assert.deepEqual(await saved(), pending);
                } finally {
                    me = account;
                }
            },
        );
        await t.test(
            'another tab acknowledging the order ends the wait',
            async testCase => {
                await openResult();
                await contains(processing);
                const peer = await otherTab(testCase);

                await peer.until(
                    '!!document.querySelector("dialog[open]")',
                    'restored payment',
                );
                await peer.evaluate(`localStorage.removeItem('${contextKey}')`);
                await atAccount();
                await noModal();
                assert.equal(state.posts.length, 0);
            },
        );
        await t.test(
            'leaving for home never routes back to payment based on storage',
            async () => {
                await openResult();
                await contains(processing);
                await send('Page.navigate', { url: `${origin}/` });
                await check(
                    `location.pathname==='/' && performance.getEntriesByType('resource').some(r=>r.name.endsWith('/billing/checkout/${pending.orderId}'))`,
                    'home resumed monitoring',
                );
                await noModal();
                assert.equal(await evaluate('location.pathname'), '/');
                assert.deepEqual(resultErrors, []);
            },
        );
    },
);
