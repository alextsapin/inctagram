import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { test } from 'node:test';

import { runNavigationInChromium, waitFor } from './run-navigation-in-chromium.mjs';

const browser = process.env.LAYOUT_CHROMIUM_PATH;
const stateKey = 'inctagram:billing:state';
const account = { userId: 'owner', username: 'billing', email: 'billing@example.test' };
const active = {
    id: 'current',
    planId: 'weekly',
    status: 'ACTIVE',
    startsAt: '2099-02-10T12:00:00Z',
    endsAt: '2099-02-17T12:00:00Z',
    nextPaymentAt: '2099-02-16T12:00:00Z',
    canCancel: true,
};
const payments = [
    {
        id: 'paid',
        paidAt: active.startsAt,
        subscriptionEndsAt: active.endsAt,
        price: 50,
        currency: 'USD',
        subscriptionType: 'WEEKLY',
        paymentType: 'STRIPE',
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

// Only arm this after the catalog and subscription have loaded. Each mock POST
// schedules one 400 ms billing operation, including an idempotent second POST.
const holdBilling = `(() => {
    const schedule = window.setTimeout;
    const requests = [];
    window.requests = requests;
    window.setTimeout = (fn, ms, ...args) => {
        if (ms !== 400) return schedule(fn, ms, ...args);
        requests.push(fn);
        return 0;
    };
    window.release = () => {
        window.setTimeout = schedule;
        requests.forEach(fn => fn());
    };
})()`;
const button = label =>
    `[...document.querySelectorAll('button')].find(el => el.getClientRects().length && el.textContent.trim() === ${JSON.stringify(
        label,
    )})`;
const cancel = button('Cancel subscription');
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
        let me = account;
        let ownReads = 0;
        let publicReads = 0;
        let revision = 'Before';
        let page = 0;

        on('Fetch.requestPaused', ({ requestId, request }) => {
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
        const state = () => evaluate(`JSON.parse(sessionStorage.getItem('${stateKey}'))`);
        const go = async (changes = {}) => {
            me = account;
            revision = 'Before';
            page += 1;
            const seed = {
                subscription: { subscription: { ...active, ...changes } },
                payments,
                checkouts: {},
            };
            const { identifier } = await send('Page.addScriptToEvaluateOnNewDocument', {
                source: `window.testPage = ${page}; sessionStorage.clear(); sessionStorage.setItem('${stateKey}', ${JSON.stringify(
                    JSON.stringify(seed),
                )});`,
            });

            await send('Page.navigate', {
                url: `${origin}/profile/settings?part=account`,
            });
            await check(
                `window.testPage === ${page} && ${text('Active')}`,
                'active subscription',
            );
            await send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
        };
        const open = async () => {
            await click('Cancel subscription');
            await check(
                `document.querySelector('dialog[open] h2')?.textContent === 'Cancel subscription?'`,
                'confirmation dialog',
            );
        };
        const confirm = async () => {
            await open();
            await evaluate(holdBilling);
            await evaluate(
                `(() => { const action = ${button(
                    'Cancel',
                )}; action.click(); action.click(); })()`,
            );
            await check(
                `${cancel}?.disabled && window.requests.length > 0`,
                'pending cancellation',
            );
            assert.equal(await evaluate('window.requests.length'), 1);
        };
        const scheduled = async () => {
            await check(text('Cancellation scheduled'), 'scheduled cancellation');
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
            assert.deepEqual((await state()).payments, payments);
        };

        await t.test(
            'catalog label, server dates and Keep plan without a POST',
            async () => {
                await go();
                assert.ok(await evaluate(text('Weekly')));
                assert.deepEqual(await evaluate(details), {
                    'Expire at': '17.02.2099',
                    'Next payment': '16.02.2099',
                });
                await open();
                await evaluate(holdBilling);
                await click('Keep plan');
                await check(
                    '!document.querySelector("dialog[open]")',
                    'closed confirmation',
                );
                assert.equal(await evaluate('window.requests.length'), 0);
                assert.deepEqual((await state()).subscription.subscription, active);
            },
        );
        await t.test(
            'retired plan falls back to planId and canCancel controls the action',
            async () => {
                await go({ planId: 'retired-2024', canCancel: false });
                assert.ok(await evaluate(text('retired-2024')));
                assert.equal(await evaluate(`!!${cancel}`), false);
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
                // Cache the history GET before holdBilling starts counting 400 ms timers.
                const history = await openHistory();

                assert.deepEqual(history, [
                    '10.02.2099',
                    '17.02.2099',
                    await evaluate(
                        'new Intl.NumberFormat(undefined, {style: "currency", currency: "USD"}).format(50)',
                    ),
                    'Weekly',
                    'Stripe',
                ]);
                await click('Account Management');
                await confirm();
                await click('My payments');
                await check(`!${text('Your subscription:')}`, 'unmounted subscription');
                await click('Account Management');
                await check(`${cancel}?.disabled`, 'pending after remount');
                assert.equal(await evaluate('window.requests.length'), 1);
                await evaluate('window.release()');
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
                const setPermission = allowed =>
                    evaluate(`(() => {
            const state = JSON.parse(sessionStorage.getItem('${stateKey}'));
            state.subscription.subscription.canCancel = ${allowed};
            sessionStorage.setItem('${stateKey}', JSON.stringify(state));
        })()`);

                await setPermission(false);
                await evaluate('window.release()');
                await check(
                    `document.body.innerText.includes(${JSON.stringify(error)})`,
                    'cancellation error',
                );
                assert.ok(await evaluate(text('Active')));
                assert.equal((await state()).subscription.subscription.status, 'ACTIVE');
                await setPermission(true);
                await confirm();
                await evaluate('window.release()');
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
                await evaluate('window.release()');
                await form('After');
                assert.ok(ownReads > before[0]);
                await click('Account Management');
                await scheduled();
                await visitProfile('After');
                assert.ok(publicReads > before[1]);
            },
        );
        await t.test(
            'a different session cannot inherit a delayed cancellation',
            async () => {
                await go();
                await confirm();
                await click('My payments');
                await check(`!${text('Your subscription:')}`, 'unmounted subscription');
                me = { ...account, userId: 'second', username: 'other' };
                await evaluate(`(() => {
            const now = Date.now;
            Date.now = () => now() + 61000;
            window.dispatchEvent(new Event('visibilitychange'));
        })()`);
                await check(
                    `JSON.parse(sessionStorage.getItem('inctagram:billing:owner')) === 'second'`,
                    'session change',
                );
                await evaluate('window.release()');
                await click('Account Management');
                await check(
                    `${text('Monthly')} && ${text('Active')} && !${cancel}?.disabled`,
                    'new active subscription',
                );
                assert.equal((await state()).subscription.subscription.status, 'ACTIVE');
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
