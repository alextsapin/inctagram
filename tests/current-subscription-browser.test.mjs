import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { test } from 'node:test';

import { billingFixture, active, historyItem } from './fixtures/billing.mjs';
import { runNavigationInChromium, waitFor } from './run-navigation-in-chromium.mjs';

const browser = process.env.LAYOUT_CHROMIUM_PATH;
const account = { userId: 'owner', username: 'billing', email: 'billing@example.test' };
const payments = [
    {
        ...historyItem,
        orderId: 'paid',
        paidAt: '2099-02-10T12:00:00Z',
        amount: 5000,
        currency: 'USD',
        planName: 'Weekly',
        provider: 'stripe',
    },
];

async function startApp(t) {
    const probe = createServer();

    probe.listen(0, '127.0.0.1');
    await once(probe, 'listening');
    const { port } = probe.address();

    await new Promise(resolve => {
        probe.close(resolve);
    });
    execFileSync(process.execPath, ['scripts/prepare-standalone.mjs']);
    const origin = `http://127.0.0.1:${port}`;
    const app = spawn(process.execPath, ['.next/standalone/server.js'], {
        // Let useProfile read the CDP fixture without a newer SSR snapshot.
        env: {
            ...process.env,
            HOSTNAME: '127.0.0.1',
            PORT: String(port),
            SERVER_API_URL: '',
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
        'production app',
    );

    return origin;
}

const button = label =>
    `[...document.querySelectorAll('button')].find(el => el.getClientRects().length && el.textContent.trim() === ${JSON.stringify(
        label,
    )})`;
const cancel = button('Turn off auto-renewal');
const text = value =>
    `document.querySelector('main')?.innerText.includes(${JSON.stringify(value)})`;
const details = `Object.fromEntries([...document.querySelectorAll('main dt')].map(dt => [dt.textContent, dt.nextElementSibling.textContent]))`;
const error = 'Something went wrong. Please try again.';

test(
    'CurrentSubscription in Account Management',
    { skip: !browser && 'set LAYOUT_CHROMIUM_PATH' },
    async t => {
        const origin = await startApp(t);
        const { send, on, evaluate } = await runNavigationInChromium(t, browser);
        const { handle, state, reset } = billingFixture(send, origin);
        let me = account;
        let ownReads = 0;
        let publicReads = 0;
        let revision = 'Before';
        let page = 0;

        on('Fetch.requestPaused', ({ requestId, request }) => {
            if (handle({ requestId, request }, me)) return;
            const { pathname } = new URL(request.url);
            let data = { items: [], totalCount: 0 };

            if (pathname.endsWith('/auth/me')) data = me;
            if (pathname === '/api/v1/profile') {
                ownReads += 1;
                data = {
                    uid: me.userId,
                    username: me.username,
                    firstName: revision,
                    lastName: null,
                    dateOfBirth: null,
                    avatar: null,
                    aboutMe: null,
                    country: null,
                    city: null,
                };
            }
            if (pathname === '/api/v1/billing/profile') {
                publicReads += 1;
                data = {
                    uid: account.userId,
                    username: account.username,
                    avatar: null,
                    subscriptions: [],
                    followers: 2,
                    publications: 0,
                    description: `Public ${revision}`,
                    accountType: revision === 'Before' ? 'personal' : 'business',
                };
            }
            send('Fetch.fulfillRequest', {
                requestId,
                responseCode: 200,
                responseHeaders: [
                    { name: 'Content-Type', value: 'application/json' },
                    { name: 'Access-Control-Allow-Origin', value: origin },
                    { name: 'Access-Control-Allow-Credentials', value: 'true' },
                ],
                body: Buffer.from(JSON.stringify(data)).toString('base64'),
            });
        });
        await send('Fetch.enable', { patterns: [{ urlPattern: '*/api/v1/*' }] });
        await send('Page.enable');
        await send('Emulation.setTimezoneOverride', { timezoneId: 'UTC' });
        await send('Emulation.setDeviceMetricsOverride', {
            width: 1280,
            height: 850,
            deviceScaleFactor: 1,
            mobile: false,
        });
        const check = (expr, label) => waitFor(() => evaluate(expr), label);
        const click = async label => {
            const target = button(label);

            await check(`${target} && !${target}.disabled`, label);
            await evaluate(`${target}.click()`);
        };
        const link = async href => {
            const target = `document.querySelector('a[href="${href}"]')`;

            await check(`!!${target}`, href);
            await evaluate(`${target}.click()`);
        };
        const go = async (changes = {}) => {
            me = account;
            revision = 'Before';
            page += 1;
            reset();
            state.subscription = { ...active, ...changes };

            state.purchases = payments;
            const { identifier } = await send('Page.addScriptToEvaluateOnNewDocument', {
                source: `window.testPage=${page}`,
            });

            await send('Page.navigate', {
                url: `${origin}/profile/settings?part=account`,
            });
            await check(
                `window.testPage === ${page} && ${text('Your subscription:')}`,
                'active subscription',
            );
            await send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
        };
        const open = async () => {
            await click('Turn off auto-renewal');
            await check(
                `document.querySelector('dialog[open] h2')?.textContent === 'Turn off auto-renewal?'`,
                'confirmation dialog',
            );
        };
        const confirm = async () => {
            await open();

            await evaluate(
                `(() => { const action = ${button(
                    'Turn off',
                )}; action.click(); action.click(); })()`,
            );
            await waitFor(() => state.cancellations.length > 0, 'cancel sent');
            await check(`${cancel}?.disabled`, 'pending cancellation');
            assert.equal(state.cancellations.length, 1);
            assert.equal(state.cancellations[0].method, 'POST');
            assert.equal(state.cancellations[0].body, undefined);
        };
        const scheduled = async () => {
            await check(text('Auto-renewal off'), 'scheduled cancellation');
            assert.deepEqual(await evaluate(details), {
                'Expire at': '17.02.2099',
                'Next payment': '—',
            });
            assert.equal(await evaluate(`!!${cancel}`), false);
            assert.equal(
                await evaluate(
                    `document.querySelector('input[value="BUSINESS"]').checked`,
                ),
                true,
            );
            assert.equal(
                await evaluate(
                    `!!document.querySelector('input[name="subscriptionPlan"], button[aria-label^="Pay with"]')`,
                ),
                false,
            );
            assert.deepEqual(state.purchases, payments);
        };

        await t.test(
            'catalog label, server dates and Keep auto-renewal without a POST',
            async () => {
                await go();
                assert.equal(await evaluate(text('Plus')), false);
                assert.deepEqual(await evaluate(details), {
                    'Expire at': '17.02.2099',
                    'Next payment': '—',
                });
                await open();

                await click('Keep auto-renewal');
                await check(
                    '!document.querySelector("dialog[open]")',
                    'closed confirmation',
                );
                assert.equal(state.cancellations.length, 0);
                assert.deepEqual(state.subscription, active);
            },
        );
        await t.test(
            'missing plan uses no invented label and autoRenew controls the action',
            async () => {
                await go({ autoRenew: false });
                assert.ok(await evaluate(text('Auto-renewal off')));
                assert.equal(await evaluate(`!!${cancel}`), false);
            },
        );
        await t.test(
            'catalog failure never hides renewal state or cancellation',
            async () => {
                await go();
                state.plans = null;
                await send('Page.reload');
                await check(
                    `!window.testPage && ${text('Could not load subscription options')}`,
                    'catalog error',
                );
                await open();
                await click('Keep auto-renewal');
            },
        );
        await t.test(
            'one POST, pending on return, paid period and history survive reload',
            async () => {
                const openHistory = async () => {
                    await click('My payments');
                    await check(
                        '!!document.querySelector("table[aria-busy=false] tbody")',
                        'payment history loaded',
                    );

                    return evaluate(
                        '[...document.querySelectorAll("tbody td")].map(cell => cell.textContent)',
                    );
                };

                await go();
                const history = await openHistory();

                assert.deepEqual(history, [
                    '10.02.2099',
                    '—',
                    await evaluate(
                        'new Intl.NumberFormat(undefined, {style: "currency", currency: "USD"}).format(50)',
                    ),
                    'Weekly',
                    'Stripe',
                    'Check',
                ]);
                await click('Account Management');
                await confirm();
                await click('My payments');
                await check(`!${text('Your subscription:')}`, 'unmounted subscription');
                await click('Account Management');
                await check(`${cancel}?.disabled`, 'pending after remount');
                assert.equal(state.cancellations.length, 1);
                await state.cancellations.at(-1).release();
                await scheduled();
                await send('Page.reload');
                await check('!window.testPage', 'new document');
                await scheduled();
                assert.deepEqual(await openHistory(), history);
            },
        );
        await t.test(
            'rejected cancellation preserves the UI and permits an explicit retry',
            async () => {
                await go();
                await confirm();
                state.rejectCancel = true;
                await state.cancellations.at(-1).release();
                await check(
                    `document.body.innerText.includes(${JSON.stringify(error)})`,
                    'cancellation error',
                );
                assert.ok(await evaluate(text('Auto-renewal on')));
                assert.equal(state.subscription.autoRenew, true);
                state.rejectCancel = false;
                state.cancellations = [];
                await confirm();
                await state.cancellations.at(-1).release();
                await scheduled();
            },
        );
        await t.test(
            'after leaving, both warm profile caches and the subscription refresh',
            async () => {
                await go();
                const visitProfile = async value => {
                    await link('/profile/billing');
                    await check(text(`Public ${value}`), 'public description');
                };
                const form = value =>
                    check(
                        `document.querySelector('#firstName')?.value === '${value}'`,
                        'own profile',
                    );

                await visitProfile('Before');
                assert.equal(
                    await evaluate(
                        `!!document.querySelector('[aria-label="Business account"]')`,
                    ),
                    false,
                );
                await link('/profile/settings');
                await form('Before');
                const before = [ownReads, publicReads];

                // Negative control: the same navigation alone must reuse the fresh caches.
                revision = 'After';
                await visitProfile('Before');
                await link('/profile/settings');
                await form('Before');
                await click('Account Management');
                await confirm();
                await click('General information');
                await form('Before');
                assert.deepEqual([ownReads, publicReads], before);
                await state.cancellations.at(-1).release();
                await form('After');
                assert.ok(ownReads > before[0]);
                await click('Account Management');
                await scheduled();
                await visitProfile('After');
                assert.ok(
                    await evaluate(
                        `!!document.querySelector('[aria-label="Business account"]')`,
                    ),
                );
                assert.ok(publicReads > before[1]);
            },
        );
        await t.test(
            'another viewer sees the server Business badge on the public profile',
            async () => {
                me = { ...account, userId: 'viewer', username: 'viewer' };
                revision = 'Visitor';
                await send('Page.navigate', { url: `${origin}/profile/billing` });
                await check(text('Public Visitor'), 'visited public profile');
                assert.ok(
                    await evaluate(
                        `!!document.querySelector('[aria-label="Business account"]')`,
                    ),
                );
            },
        );
        await t.test(
            'a different session cannot inherit a delayed cancellation',
            async () => {
                await go();
                await confirm();
                await click('My payments');
                await check(`!${text('Your subscription:')}`, 'unmounted subscription');
                state.subscription = { ...active, businessUntil: '2099-02-18T12:00:00Z' };
                me = { ...account, userId: 'second', username: 'other' };
                await evaluate(`(() => {
            const now = Date.now;
            Date.now = () => now() + 61000;
            window.dispatchEvent(new Event('visibilitychange'));
        })()`);
                await waitFor(
                    () => state.reads.filter(value => value === 'purchases').length > 1,
                    'new user history',
                );
                await click('Account Management');
                await check(
                    `${text('18.02.2099')} && ${text(
                        'Auto-renewal on',
                    )} && !${cancel}?.disabled`,
                    'new active subscription',
                );
                assert.equal(state.subscription.autoRenew, true);
                assert.equal(
                    await evaluate(
                        `document.body.innerText.includes(${JSON.stringify(error)})`,
                    ),
                    false,
                );
            },
        );
    },
);
