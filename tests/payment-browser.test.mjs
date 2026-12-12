import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { test } from 'node:test';

import { runNavigationInChromium, waitFor } from './run-navigation-in-chromium.mjs';

const browser = process.env.LAYOUT_CHROMIUM_PATH;
const images = process.env.PAYMENT_SCREENSHOT_DIR;
const stateKey = 'inctagram:billing:state';
const contextKey = 'inctagram:payment:checkout';
const baseState = { subscription: { subscription: null }, payments: [], checkouts: {} };
const account = {
    userId: 'payment-test',
    username: 'billing',
    email: 'billing@example.test',
};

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
        execFileSync(process.execPath, ['scripts/prepare-standalone.mjs']);
        const origin = `http://127.0.0.1:${port}`;
        const app = spawn(process.execPath, ['.next/standalone/server.js'], {
            env: { ...process.env, HOSTNAME: '127.0.0.1', PORT: String(port) },
            stdio: 'ignore',
            windowsHide: true,
        });

        t.after(() => app.kill());
        await waitFor(
            () =>
                fetch(`${origin}/messenger`)
                    .then(r => r.ok)
                    .catch(() => false),
            'production app',
        );
        const { send, evaluate, on } = await runNavigationInChromium(t, browser);
        let me = account;
        let meStatus = 200;
        let meReads = 0;

        on('Fetch.requestPaused', ({ requestId, request }) => {
            const isMe = request.url.endsWith('/auth/me');

            if (isMe) meReads += 1;
            send('Fetch.fulfillRequest', {
                requestId,
                responseCode: isMe ? meStatus : 200,
                responseHeaders: [
                    { name: 'Content-Type', value: 'application/json' },
                    { name: 'Access-Control-Allow-Origin', value: origin },
                    { name: 'Access-Control-Allow-Credentials', value: 'true' },
                ],
                body: Buffer.from(JSON.stringify(isMe ? me : {})).toString('base64'),
            });
        });
        await send('Fetch.enable', { patterns: [{ urlPattern: '*/api/v1/*' }] });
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
        const go = async (seed = {}, query = '') => {
            const data = { [stateKey]: baseState, ...seed };
            const { identifier } = await send('Page.addScriptToEvaluateOnNewDocument', {
                source: `sessionStorage.clear(); for(const [k,v] of Object.entries(${JSON.stringify(
                    data,
                )})) sessionStorage.setItem(k,JSON.stringify(v));`,
            });

            await send('Page.navigate', {
                url: `${origin}/profile/settings?part=account${query}`,
            });
            await check(
                'document.readyState==="complete" && document.querySelector("main h1")?.textContent==="Profile Settings"',
                'settings loaded',
            );
            await send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
        };
        const business = () => click('input[value="BUSINESS"]');
        const stripe = () => click('button[aria-label="Pay with Stripe"]');
        const controls = () =>
            check(
                'document.querySelector(\'input[value="PERSONAL"]\')?.checked',
                'Personal selected',
            );
        const saved = () =>
            evaluate(`JSON.parse(sessionStorage.getItem('${contextKey}'))`);
        const settled = () =>
            evaluate(`JSON.parse(sessionStorage.getItem('${stateKey}'))`);

        await t.test(
            'catalog selection, consent reset, double submit and server-confirmed success',
            async () => {
                await resize(1280);
                await go();
                await controls();
                await business();
                await check(
                    `['$10 per 1 Day', '$50 per 7 Days', '$100 per month'].every(label => document.querySelector('main').textContent.includes(label))`,
                    'BLD-171 plan labels',
                );
                await click('input[value="weekly"]');
                await click('input[value="PERSONAL"]');
                await business();
                await check(
                    'document.querySelector(\'input[value="weekly"]\')?.checked',
                    'plan retained after switching account type',
                );
                await check(
                    '!!document.querySelector(\'button[aria-label="Pay with YooKassa"]\')',
                    'YooKassa available',
                );
                await screenshot('methods-desktop');
                await stripe();
                await modal('Create payment');
                assert.equal(
                    await evaluate(
                        '[...document.querySelectorAll("dialog[open] button")].find(el => el.textContent === "OK").disabled',
                    ),
                    true,
                );
                await screenshot('confirmation-desktop');
                await click('dialog[open] input');
                await click('dialog[open] button[aria-label="Close"]');
                assert.equal(await saved(), null);
                await stripe();
                await modal('Create payment');
                assert.equal(
                    await evaluate(
                        'document.querySelector("dialog[open] input").checked',
                    ),
                    false,
                );
                await click('dialog[open] input');
                await evaluate(
                    `const ok=[...document.querySelectorAll('dialog[open] button')].find(el=>el.textContent==='OK');ok.click();ok.click();`,
                );
                await modal('Processing');
                await screenshot('processing-desktop');
                const context = await saved();

                assert.equal(context.planId, 'weekly');
                assert.equal(context.paymentMethodId, 'stripe');
                await button('Close');
                await button('View payment status');
                await modal('Processing');
                const before = meReads;

                await modal('Success');
                await check(
                    'document.querySelector(\'input[value="PERSONAL"]\')?.disabled',
                    'current subscription updated',
                );
                assert.ok(meReads > before);
                assert.equal((await settled()).payments.length, 1);
                await screenshot('success-desktop');
                await button('OK');
                await check(
                    `sessionStorage.getItem('${contextKey}')===null`,
                    'acknowledged',
                );
            },
        );
        const fixture = (result, delay = 60_000) => ({
            [contextKey]: {
                userId: account.userId,
                checkoutId: 'resume',
                planId: 'weekly',
                paymentMethodId: 'stripe',
            },
            [stateKey]: {
                ...baseState,
                checkouts: {
                    resume: {
                        status: 'PENDING',
                        result,
                        settlesAt: Date.now() + delay,
                        purchase: {
                            planId: 'weekly',
                            subscriptionType: 'WEEKLY',
                            durationDays: 7,
                            price: 50,
                            currency: 'USD',
                            paymentMethodId: 'stripe',
                            provider: 'STRIPE',
                        },
                    },
                },
            },
        });

        await t.test(
            'reload, cancelled return and pageshow reconcile a long pending checkout',
            async () => {
                await resize(390);
                await go(
                    fixture('FAILED'),
                    '&payment=cancel&checkoutId=resume&lang=en#account',
                );
                await modal('Processing');
                assert.equal(
                    await evaluate('location.search+location.hash'),
                    '?part=account&lang=en#account',
                );
                assert.ok(
                    await evaluate(
                        'document.body.textContent.includes("You left the payment page")',
                    ),
                );
                await screenshot('processing-mobile');
                await send('Page.reload');
                await modal('Processing');
                await evaluate(
                    `const state=JSON.parse(sessionStorage.getItem('${stateKey}'));state.checkouts.resume.settlesAt=Date.now()-1;sessionStorage.setItem('${stateKey}',JSON.stringify(state));window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}));`,
                );
                await modal('Error');
                await screenshot('failed-mobile');
                await button('Back to payment');
                await check(
                    'document.querySelector(\'input[value="weekly"]\')?.checked',
                    'restored plan',
                );
                await check(
                    `document.querySelector('button[aria-label="Pay with Stripe"]')?.dataset.preferred === 'true'`,
                    'restored method',
                );
                assert.equal(await saved(), null);
                await screenshot('restored-selection-mobile');
            },
        );
        await t.test(
            'foreign and fabricated returns cannot activate Business',
            async () => {
                const data = fixture('PAID');

                data[contextKey].userId = 'someone-else';
                await go(data, '&payment=success&checkoutId=resume');
                await controls();
                assert.equal(await saved(), null);
                assert.equal(
                    await evaluate('document.querySelector("dialog[open]")!==null'),
                    false,
                );
            },
        );
        await t.test('empty catalogs and unavailable methods', async () => {
            await go({ 'inctagram:billing:plans': [] });
            await controls();
            await business();
            await check(
                'document.body.textContent.includes("No subscription plans available")',
                'empty catalog',
            );
            await go({ 'inctagram:billing:payment-methods': [] });
            await controls();
            await business();
            await check(
                'document.body.textContent.includes("No payment methods available")',
                'no methods',
            );
        });
        await t.test('active subscription disables personal and checkout', async () => {
            await go({ [stateKey]: { payments: [], checkouts: {} } });
            await check(
                'document.querySelector(\'input[value="PERSONAL"]\')?.disabled',
                'active subscription',
            );
            assert.equal(
                await evaluate(
                    'document.querySelector(\'button[aria-label="Pay with Stripe"]\')',
                ),
                null,
            );
        });
        await t.test(
            'pageshow dismisses stale consent and preserves responsive layout',
            async () => {
                await resize(768);
                await go();
                await controls();
                await business();
                await stripe();
                await modal('Create payment');
                await evaluate(
                    "window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}))",
                );
                await check(
                    '!document.querySelector("dialog[open]")',
                    'confirmation closed',
                );
                await screenshot('business-tablet');
                await resize(390);
                await screenshot('business-mobile');
            },
        );
        await t.test(
            'consent cannot authorize a changed quote or removed method',
            async () => {
                await go();
                await controls();
                await business();
                await stripe();
                await modal('Create payment');
                await click('dialog[open] input');
                await evaluate(
                    `const plans=JSON.parse(sessionStorage.getItem('inctagram:billing:plans'));plans[0].price=74;sessionStorage.setItem('inctagram:billing:plans',JSON.stringify(plans));`,
                );
                await button('OK');
                await check(
                    '!document.querySelector("dialog[open]")',
                    'stale quote closed',
                );
                assert.equal(await saved(), null);
                await stripe();
                await modal('Create payment');
                await click('dialog[open] input');
                await evaluate(
                    "sessionStorage.setItem('inctagram:billing:payment-methods','[]')",
                );
                await button('OK');
                await check(
                    'document.body.textContent.includes("No payment methods available")',
                    'removed method',
                );
                assert.equal(Object.keys((await settled()).checkouts).length, 0);
            },
        );
        await t.test(
            'an unknown POST result stays blocked until explicit review',
            async () => {
                const data = fixture('PAID');

                delete data[contextKey];
                await go(data);
                await controls();
                await business();
                await stripe();
                await modal('Create payment');
                await click('dialog[open] input');
                await button('OK');
                await check(
                    'document.body.textContent.includes("Could not confirm checkout creation")',
                    'checkout creation error',
                );
                assert.equal((await saved()).checkoutId, null);
                assert.equal(Object.keys((await settled()).checkouts).length, 1);
                const blockedStripe =
                    'document.querySelector(\'button[aria-label="Pay with Stripe"]\')?.disabled';
                const attempt = await saved();

                await check(blockedStripe, 'uncertain payment blocked');
                await button('Dismiss');
                assert.deepEqual(await saved(), attempt);
                await check(blockedStripe, 'dismissal preserves block');
                await button('View checkout status');
                await button('Review payment options');
                await check(
                    'document.body.textContent.includes("A previous checkout could not be verified")',
                    'unavailable recovery',
                );
                assert.deepEqual(await saved(), attempt);
                assert.ok(await evaluate(blockedStripe));
                await button('My payments');
                await button('Account Management');
                await business();
                await check(blockedStripe, 'navigation preserves block');
                await send('Page.reload');
                await check(
                    'document.body.textContent.includes("Could not confirm checkout creation")',
                    'unknown attempt restored',
                );
                assert.equal(Object.keys((await settled()).checkouts).length, 1);
            },
        );
        await t.test(
            'a failed status query can recover, sync failure preserves PAID',
            async () => {
                const data = fixture('PAID');
                const original = data[stateKey];

                data[stateKey] = baseState;
                await go(data);
                await modal('Processing');
                await check(
                    'document.body.textContent.includes("Could not check payment status")',
                    'status error',
                );
                original.checkouts.resume.settlesAt = Date.now() - 1;
                await evaluate(
                    `sessionStorage.setItem('${stateKey}',${JSON.stringify(
                        JSON.stringify(original),
                    )})`,
                );
                meStatus = 503;
                try {
                    await button('Check status');
                    await modal('Success');
                    await check(
                        'document.body.textContent.includes("Could not update account data")',
                        'sync failure',
                    );
                    meStatus = 200;
                    await button('Retry');
                    await check(
                        '!document.body.textContent.includes("Could not update account data")',
                        'sync retried',
                    );
                    await check(
                        'document.querySelector(\'input[value="PERSONAL"]\')?.disabled',
                        'paid account',
                    );
                    assert.equal((await settled()).payments.length, 1);
                } finally {
                    meStatus = 200;
                }
            },
        );
        await t.test(
            'payment continues on another settings tab and can be acknowledged on return',
            async () => {
                await go(fixture('PAID', 2500));
                await modal('Processing');
                await button('Close');
                await button('My payments');
                const before = meReads;

                await waitFor(
                    () => meReads > before,
                    'background payment reconciliation',
                );
                await button('Account Management');
                await modal('Success');
                await button('OK');
                await check(
                    `sessionStorage.getItem('${contextKey}')===null`,
                    'success acknowledged',
                );
                await evaluate(
                    "window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}))",
                );
                assert.equal(
                    await evaluate('!!document.querySelector("dialog[open]")'),
                    false,
                );
            },
        );
        await t.test(
            'logout clears processing and a new user cannot inherit the checkout',
            async () => {
                await resize(1280);
                await go(fixture('PAID'));
                await modal('Processing');
                await button('Close');
                await click(
                    'nav[aria-label="Main navigation"] button[aria-haspopup="dialog"]',
                );
                await button('Yes');
                await check('location.pathname==="/sign-in"', 'signed out');
                assert.equal(await saved(), null);
                assert.equal(await settled(), null);
                me = { ...account, userId: 'next-user' };
                try {
                    const data = fixture('PAID');

                    data['inctagram:billing:owner'] = account.userId;
                    await go(data);
                    await check(
                        'document.querySelector(\'input[value="PERSONAL"]\')?.disabled',
                        'new account initial state',
                    );
                    assert.equal(await saved(), null);
                    assert.equal((await settled()).checkouts.resume, undefined);
                } finally {
                    me = account;
                }
            },
        );
        await t.test(
            'catalog error exposes Retry and loading recovers with updated plans',
            async () => {
                // Invalid catalog data exercises the existing query error and retry flow.
                await go({ 'inctagram:billing:plans': {} });
                await check(
                    '!!document.querySelector(\'div[aria-label="Loading subscription options"]\')',
                    'loading skeleton',
                );
                await check(
                    'document.body.textContent.includes("Could not load subscription options")',
                    'catalog error',
                );
                const replacement = {
                    id: 'new-id',
                    price: 15,
                    currency: 'EUR',
                    subscriptionType: 'WEEKLY',
                    durationDays: 7,
                };

                await evaluate(
                    `sessionStorage.setItem('inctagram:billing:plans',${JSON.stringify(
                        JSON.stringify([replacement]),
                    )})`,
                );
                await button('Retry');
                await controls();
                await business();
                await check(
                    'document.querySelector(\'input[value="new-id"]\')?.checked',
                    'first available plan',
                );
                await stripe();
                await modal('Create payment');
                await click('dialog[open] input');
                replacement.id = 'replacement';
                await evaluate(
                    `sessionStorage.setItem('inctagram:billing:plans',${JSON.stringify(
                        JSON.stringify([replacement]),
                    )})`,
                );
                await button('OK');
                await check(
                    'document.querySelector(\'input[value="replacement"]\')?.checked',
                    'fallback after plan removal',
                );
                assert.equal(await saved(), null);
            },
        );
        await t.test(
            'a confirmed create rejection allows a second purchase through fresh validation',
            async () => {
                await go();
                await controls();
                await business();
                await stripe();
                await modal('Create payment');
                await click('dialog[open] input');
                // Hide the plan during creation, after the confirmation reads the catalog.
                await evaluate(`(() => {
                const get = Storage.prototype.getItem;
                let reads = 0;
                Storage.prototype.getItem = function (key) {
                    if (key === 'inctagram:billing:plans' && ++reads === 2) {
                        Storage.prototype.getItem = get;
                        return '[]';
                    }
                    return get.call(this, key);
                };
            })()`);
                await button('OK');
                await check(
                    'document.body.textContent.includes("Checkout was not created")',
                    'confirmed rejection',
                );
                assert.equal(await saved(), null);
                assert.deepEqual((await settled()).checkouts, {});
                await stripe();
                await modal('Create payment');
                await click('dialog[open] input');
                await button('OK');
                await modal('Processing');
                assert.ok((await saved()).checkoutId);
            },
        );
        await t.test(
            'mock recovery restores the correlated checkout and clears a proven absent attempt',
            async () => {
                const found = fixture('PAID');

                found[contextKey].checkoutId = null;
                found[contextKey].attemptId = 'lost-mock-response';
                found[stateKey].checkouts.resume.attemptId = 'lost-mock-response';
                await go(found);
                await button('Review payment options');
                await modal('Processing');
                assert.equal((await saved()).checkoutId, 'resume');
                assert.deepEqual(Object.keys((await settled()).checkouts), ['resume']);

                await go({ [contextKey]: found[contextKey] });
                await button('Review payment options');
                await check(
                    'document.body.textContent.includes("No checkout was created")',
                    'definitive absence',
                );
                assert.equal(await saved(), null);
                await business();
                await stripe();
                await modal('Create payment');
            },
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
            'unauthorized during PENDING clears payment and the same account starts clean',
            async () => {
                await go(fixture('PAID', 180_000));
                await modal('Processing');
                meStatus = 401;
                try {
                    await nextSessionRead();
                    await check(
                        'location.pathname==="/sign-in"',
                        'unauthorized redirect',
                    );
                    assert.equal(await saved(), null);
                    assert.equal(await settled(), null);
                } finally {
                    meStatus = 200;
                }
                await send('Page.navigate', {
                    url: `${origin}/profile/settings?part=account`,
                });
                await check(
                    'document.querySelector(\'input[value="PERSONAL"]\')?.disabled',
                    'clean demo subscription on re-entry',
                );
                assert.equal(await saved(), null);
                assert.deepEqual((await settled()).checkouts, {});
            },
        );
        await t.test('guest during PENDING clears checkout and mock state', async () => {
            await go(fixture('PAID', 180_000));
            await modal('Processing');
            me = null;
            try {
                await nextSessionRead();
                await check('location.pathname==="/sign-in"', 'guest redirect');
                assert.equal(await saved(), null);
                assert.equal(await settled(), null);
            } finally {
                me = account;
            }
        });
        await t.test(
            'temporary session API error preserves PENDING and the purchase block',
            async () => {
                await go(fixture('PAID', 180_000));
                await modal('Processing');
                meStatus = 503;
                try {
                    await nextSessionRead();
                    await button('Close');
                    await button('View payment status');
                    await modal('Processing');
                    assert.equal((await saved()).checkoutId, 'resume');
                    assert.equal((await settled()).checkouts.resume.status, 'PENDING');
                } finally {
                    meStatus = 200;
                }
            },
        );
    },
);
