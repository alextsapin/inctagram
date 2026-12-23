import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { after, test } from 'node:test';

import { createElement } from 'react';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';

const src = new URL('../src/', import.meta.url);
// Load the real entity entry points with the app's TypeScript paths.
const hooks = registerHooks({
    resolve(specifier, context, nextResolve) {
        const parent = new URL(context.parentURL ?? import.meta.url);

        if (!parent.href.startsWith(src.href)) return nextResolve(specifier, context);

        if (specifier === '@/shared/api')
            return { url: new URL('shared/api/index.ts', src).href, shortCircuit: true };
        const target = specifier.startsWith('@/')
            ? new URL(specifier.slice(2), src)
            : new URL(specifier, parent);

        if (specifier.startsWith('@/') || specifier.startsWith('.')) {
            target.pathname += '.ts';

            if (existsSync(target)) {
                target.search = parent.search;

                return { url: target.href, shortCircuit: true };
            }
        }

        return nextResolve(specifier, context);
    },
    load(url, context, nextLoad) {
        if (!url.startsWith(src.href)) return nextLoad(url, context);

        const file = new URL(url);
        const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
            fileName: file.pathname,
            compilerOptions: {
                target: ts.ScriptTarget.ESNext,
                module: ts.ModuleKind.ESNext,
            },
        });

        return { format: 'module', source: outputText, shortCircuit: true };
    },
});

const loadBilling = () => {
    return Promise.all([
        import(new URL(`entities/subscription/index.ts`, src)),
        import(new URL(`entities/payment/index.ts`, src)),
    ]);
};

const [
    {
        subscriptionApi,
        clearPaymentSession,
        enterBillingSession,
        formatSubscriptionType,
        getCheckoutSessionSignal,
        plansApi,
        paymentMethodsApi,
        subscriptionQueryKeys,
        planQueryKeys,
        paymentMethodQueryKeys,
        useCancelSubscription,
    },
    { paymentApi, paymentQueryKeys },
] = await loadBilling();

test('subscription labels follow the catalog and preserve historical values', () => {
    assert.equal(formatSubscriptionType('DAILY'), 'Daily');
    assert.equal(formatSubscriptionType('WEEKLY'), 'Weekly');
    assert.equal(formatSubscriptionType('MONTHLY'), 'Monthly');
    ['YEARLY', ' Legacy Plan ', 'constructor', '__proto__'].forEach(value => {
        assert.equal(formatSubscriptionType(value), value);
    });
});

test('missing, blank and malformed subscription types have a safe label', () => {
    assert.equal(formatSubscriptionType(), '—');
    [null, '', '  ', 42, false, [], {}, Symbol('plan')].forEach(value => {
        assert.equal(formatSubscriptionType(value), '—');
    });
});

// Exercise the real mutation after its component has gone away.
const cancellation = (client, onSuccess) => {
    let mutation;

    const Probe = () => {
        mutation = useCancelSubscription({ onSuccess });

        return null;
    };

    renderToStaticMarkup(
        createElement(QueryClientProvider, { client }, createElement(Probe)),
    );

    return mutation.mutateAsync;
};

test('a rejected refresh cannot turn a successful cancellation into a failed DELETE', async t => {
    const client = new QueryClient();
    const currentKey = subscriptionQueryKeys.current();
    const post = t.mock.method(subscriptionApi, 'cancelSubscription', async () => {});
    const refresh = t.mock.fn(async () => {
        throw new Error('Profile update failed');
    });

    client.setQueryData(currentKey, { subscription: null });
    client.setQueryData(paymentQueryKeys.all, []);
    await cancellation(client, refresh)();
    assert.equal(post.mock.callCount(), 1);
    assert.equal(refresh.mock.callCount(), 1);
    assert.ok(client.getQueryState(currentKey).isInvalidated);
    assert.equal(client.getQueryState(paymentQueryKeys.all).isInvalidated, false);
});

test('a late DELETE success cannot invalidate a new session for the same user', async t => {
    const client = new QueryClient();
    const started = Promise.withResolvers();
    const response = Promise.withResolvers();
    const refresh = t.mock.fn();

    t.mock.method(subscriptionApi, 'cancelSubscription', () => {
        started.resolve();

        return response.promise;
    });
    enterBillingSession('owner');
    const pending = cancellation(client, refresh)();

    await started.promise;
    clearPaymentSession();
    enterBillingSession('owner');
    client.setQueryData(subscriptionQueryKeys.current(), { subscription: null });
    response.resolve();
    await pending;
    assert.equal(refresh.mock.callCount(), 0);
    assert.equal(
        client.getQueryState(subscriptionQueryKeys.current()).isInvalidated,
        false,
    );
});

const { instance } = await import(new URL('shared/api/index.ts', src));
const { readEvents, observeCheckout } = await import(
    new URL('features/manage-subscription/model/billingEvents.ts', src)
);

after(() => hooks.deregister());

const response = (t, data) => {
    const calls = [];
    const original = instance.defaults.adapter;

    t.after(() => {
        instance.defaults.adapter = original;
    });
    instance.defaults.adapter = async config => {
        calls.push(config);

        return { data, status: 200, headers: {}, config };
    };

    return calls;
};

test('separate query keys for server resources', () => {
    const keys = [
        planQueryKeys.list(),
        paymentMethodQueryKeys.list(),
        subscriptionQueryKeys.current(),
        paymentQueryKeys.attempts(),
        paymentQueryKeys.purchases(),
        paymentQueryKeys.receipts(),
    ];

    assert.equal(new Set(keys.map(JSON.stringify)).size, 6);
});
test('catalog accepts new periods, preserves units, drops unavailable plans', async t => {
    const plan = {
        id: 7,
        name: 'Annual',
        durationDays: 365,
        amount: 900,
        currency: 'EUR',
    };
    const calls = response(t, [plan, { ...plan, id: 8, available: false }]);

    assert.deepEqual((await plansApi.getPlans()).items, [
        { id: 7, name: 'Annual', durationDays: 365, price: 900, currency: 'EUR' },
    ]);
    assert.equal(calls[0].url, '/api/v1/billing/plans');
});
test('providers have no plan filter and reject unsupported or disabled entries', async t => {
    const calls = response(t, [
        { id: 1, provider: 'stripe' },
        { id: 2, provider: 'unknown' },
        { id: 3, provider: 'stripe', available: false },
    ]);

    assert.deepEqual(
        (await paymentMethodsApi.getPaymentMethods()).items.map(row => row.id),
        [1],
    );
    assert.equal(calls[0].url, '/api/v1/billing/payment-methods');
    assert.equal(calls[0].params, undefined);
});
test('unknown account capabilities never authorize purchases', async t => {
    response(t, { userId: 'owner' });
    assert.equal((await subscriptionApi.getCurrentSubscription()).canPurchase, null);
});
test('creation sends exactly four fields and never interprets request ID as order ID', async t => {
    const dto = {
        planId: 2,
        provider: 'stripe',
        autoRenew: false,
        requestId: crypto.randomUUID(),
    };
    const calls = response(t, { orderId: 'separate' });

    assert.equal(
        (
            await subscriptionApi.createCheckout(
                { ...dto, test: true, paymentMethodId: 2 },
                getCheckoutSessionSignal(),
            )
        ).orderId,
        'separate',
    );
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, '/api/v1/billing/subscriptions');
    assert.deepEqual(JSON.parse(calls[0].data), dto);
});
test('DELETE uses no ID or body and accepts empty success', async t => {
    const calls = response(t, '');

    await subscriptionApi.cancelSubscription(getCheckoutSessionSignal());
    assert.equal(calls[0].url, '/api/v1/billing/auto-renew');
    assert.equal(calls[0].method, 'delete');
    assert.equal(calls[0].data, undefined);
});
const options = { signal: new AbortController().signal };

test('purchases use paidAt only and preserve historical currency, amount and plan', async t => {
    const row = {
        provider: 'stripe',
        amount: 1000,
        planName: 'Retired',
        currency: 'USD',
        createdAt: '2099-12-01',
    };
    const calls = response(t, [
        { ...row, orderId: 'a', paidAt: null },
        { ...row, orderId: 'b', paidAt: '2026-01-01' },
        { ...row, orderId: 'c', paidAt: '2026-02-01' },
    ]);
    const rows = await paymentApi.getPurchases(options);

    assert.deepEqual(
        rows.map(item => item.orderId),
        ['c', 'b', 'a'],
    );
    assert.equal(rows[2].paidAt, null);
    assert.equal(rows[0].amount, 1000);
    assert.equal(rows[0].planName, 'Retired');
    assert.equal(calls[0].url, '/api/v1/billing/purchases');
    assert.equal(calls[0].params, undefined);
});
test('all attempts include pending records without a payment ID', async t => {
    const calls = response(t, [
        { orderId: 'a', status: 'processing', paymentId: null, paidAt: null },
    ]);

    assert.deepEqual(await paymentApi.getAttempts(options), [
        { orderId: 'a', status: 'processing' },
    ]);
    assert.equal(calls[0].url, '/api/v1/billing/payments');
});
test('aborted billing reads never reach transport', async t => {
    const calls = response(t, []);
    const signal = AbortSignal.abort();

    await Promise.all(
        [
            plansApi.getPlans,
            paymentMethodsApi.getPaymentMethods,
            paymentApi.getPurchases,
            paymentApi.getAttempts,
            paymentApi.getReceipts,
        ].map(fn => assert.rejects(fn({ signal }))),
    );
    assert.equal(calls.length, 0);
});
test('SSE handles split CRLF, multiple data lines, comments and other orders', async () => {
    const events = [
        ':heartbeat\n\nevent: update\r',
        '\ndata: {"orderId":\r\ndata: "a"}\r\n\r\n',
        'data: {"orderId":"foreign"}\n\ndata: ok\n\ndata: partial',
    ];
    const stream = new ReadableStream({
        start(controller) {
            events.forEach(value => controller.enqueue(new TextEncoder().encode(value)));
            controller.close();
        },
    });
    let count = 0;

    await readEvents(stream, 'a', () => {
        count += 1;
    });
    assert.equal(count, 2);
});
test('SSE reconnects sequentially and abort cancels the next reconnect without AbortSignal.any', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const urls = [];
    const session = new AbortController();

    t.mock.method(instance, 'get', async url => {
        urls.push(url);

        return {
            headers: { 'content-type': 'text/event-stream' },
            data: new ReadableStream({
                start(controller) {
                    controller.close();
                },
            }),
        };
    });
    let reads = 0;
    const stop = observeCheckout(
        'id/x',
        () => {
            reads += 1;
        },
        session.signal,
    );
    const flush = () =>
        new Promise(resolve => {
            setImmediate(resolve);
        });

    await flush();
    assert.deepEqual(urls, ['/api/v1/billing/subscriptions/id%2Fx/events']);
    t.mock.timers.tick(2000);
    await flush();
    assert.equal(reads, 2);
    t.mock.timers.tick(2000);
    assert.equal(urls.length, 2);
    session.abort();
    t.mock.timers.tick(60000);
    stop();
    assert.equal(urls.length, 2);
});
