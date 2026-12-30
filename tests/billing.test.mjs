import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { after, test } from 'node:test';

import { createElement } from 'react';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AxiosError } from 'axios';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';

import { snapshot, pending, plan, methods, historyItem } from './fixtures/billing.mjs';

const src = new URL('../src/', import.meta.url);
// Load the real entity entry points with the app's TypeScript paths.
const hooks = registerHooks({
    resolve(specifier, context, nextResolve) {
        const parent = new URL(context.parentURL ?? import.meta.url);

        if (!parent.href.startsWith(src.href)) return nextResolve(specifier, context);

        if (specifier === '@/entities/subscription')
            return {
                url: new URL('entities/subscription/index.ts', src).href,
                shortCircuit: true,
            };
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
        parseCheckout,
        checkoutDecision,
        isTerminal,
        clearPaymentSession,
        enterBillingSession,
        getCheckoutSessionSignal,
        plansApi,
        paymentMethodsApi,
        subscriptionQueryKeys,
        planQueryKeys,
        paymentMethodQueryKeys,
        useCancelSubscription,
    },
    { paymentApi, paymentQueryKeys, formatPaymentType },
] = await loadBilling();

test('payment type labels map known providers and keep historical values', () => {
    assert.equal(formatPaymentType('stripe'), 'Stripe');
    assert.equal(formatPaymentType('yookassa'), 'YooKassa');
    ['paypal', ' Legacy Gateway ', 'constructor'].forEach(value => {
        assert.equal(formatPaymentType(value), value);
    });
});

test('missing, blank and malformed payment types have a safe label', () => {
    assert.equal(formatPaymentType(), '—');
    [null, '', '  ', 42, false, [], {}, Symbol('pay')].forEach(value => {
        assert.equal(formatPaymentType(value), '—');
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

test('a rejected refresh cannot turn a successful cancellation into a failed POST', async t => {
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

test('a late POST success cannot invalidate a new session for the same user', async t => {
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

const { instance, setAccessToken } = await import(new URL('shared/api/index.ts', src));
const { readEvents, observeCheckout } = await import(
    new URL('features/manage-subscription/model/billingEvents.ts', src)
);

const { monitorCheckout } = await import(
    new URL('features/manage-subscription/model/checkoutMonitor.ts', src)
);

after(() => hooks.deregister());

const response = (t, data, status = 200) => {
    const calls = [];
    const original = instance.defaults.adapter;

    t.after(() => {
        instance.defaults.adapter = original;
    });
    instance.defaults.adapter = async config => {
        calls.push(config);

        return { data, status, headers: {}, config };
    };

    return calls;
};

test('separate query keys for server resources', () => {
    const keys = [
        planQueryKeys.list(),
        paymentMethodQueryKeys.list(),
        subscriptionQueryKeys.current(),
        paymentQueryKeys.purchases(),
        paymentQueryKeys.receipts(),
    ];

    assert.equal(new Set(keys.map(JSON.stringify)).size, 5);
});
test('catalog accepts new periods, preserves units, drops unavailable plans', async t => {
    const periods = ['PT5M', 'P1M', 'P3M', 'P1Y'];
    const calls = response(t, [
        ...periods.map((expTime, i) => ({ ...plan, id: i + 1, expTime })),
        { ...plan, id: 8, type: 'personal' },
    ]);
    const { items } = await plansApi.getPlans();

    assert.deepEqual(
        items.map(item => item.expTime),
        periods,
    );
    assert.equal(items[0].price, plan.price);
    assert.equal(calls[0].url, '/api/v1/billing/plans');
});
test('providers have no plan filter and reject unsupported or disabled entries', async t => {
    const calls = response(t, [...methods, { id: 5, method: 'stripe.exe' }]);

    assert.deepEqual(
        (await paymentMethodsApi.getPaymentMethods()).items.map(item => item.provider),
        ['stripe', 'yookassa'],
    );
    assert.equal(calls[0].url, '/api/v1/billing/payment-methods');
    assert.equal(calls[0].params, undefined);
});
test('the Russian catalog name maps to the YooKassa payment button', async t => {
    response(t, [{ id: 2, method: 'ЮКасса' }]);
    assert.deepEqual((await paymentMethodsApi.getPaymentMethods()).items, [
        { id: 2, provider: 'yookassa', name: 'YooKassa' },
    ]);
});
test('unknown account capabilities never authorize purchases', async t => {
    response(t, { userId: 'owner' });
    await assert.rejects(subscriptionApi.getCurrentSubscription());
});
test('creation sends exactly four fields and never interprets request ID as order ID', async t => {
    const dto = {
        planId: 2,
        provider: 'stripe',
        autoRenew: true,
        requestId: crypto.randomUUID(),
    };
    const calls = response(t, snapshot, 202);

    assert.equal(
        (
            await subscriptionApi.createCheckout(
                { ...dto, test: true, paymentMethodId: 2 },
                getCheckoutSessionSignal(),
            )
        ).orderId,
        snapshot.orderId,
    );
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, '/api/v1/billing/checkout');
    assert.deepEqual(JSON.parse(calls[0].data), dto);
});
test('POST uses no ID or body and accepts empty success', async t => {
    const calls = response(t, '', 204);

    await subscriptionApi.cancelSubscription(getCheckoutSessionSignal());
    assert.equal(calls[0].url, '/api/v1/billing/subscription/cancel');
    assert.equal(calls[0].method, 'post');
    assert.equal(calls[0].data, undefined);
});
const options = { signal: new AbortController().signal };

test('purchases use paidAt only and preserve historical currency, amount and plan', async t => {
    const row = {
        ...historyItem,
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
test('aborted billing reads never reach transport', async t => {
    const calls = response(t, []);
    const signal = AbortSignal.abort();

    await Promise.all(
        [
            plansApi.getPlans,
            paymentMethodsApi.getPaymentMethods,
            paymentApi.getPurchases,
            paymentApi.getReceipts,
        ].map(fn => assert.rejects(fn({ signal }))),
    );
    assert.equal(calls.length, 0);
});
test('unknown historical providers and currencies do not hide valid purchases', async t => {
    response(t, [
        { ...historyItem, orderId: 'ok', provider: 'stripe', currency: 'USD' },
        {
            ...historyItem,
            orderId: 'odd',
            provider: 'paypal',
            currency: 'EUR',
            amount: 42,
        },
        { ...historyItem, orderId: '', provider: 'stripe', currency: 'USD' },
        { ...historyItem, orderId: 'blank', provider: '', planName: '', amount: 'x' },
        {
            ...historyItem,
            orderId: 'nodate',
            planName: undefined,
            paidAt: 'not-a-date',
        },
    ]);
    const rows = await paymentApi.getPurchases(options);

    assert.deepEqual(
        rows.map(item => [
            item.orderId,
            item.provider,
            item.currency,
            item.amount,
            item.planName,
            item.paidAt,
        ]),
        [
            ['ok', 'stripe', 'USD', 1000, 'Retired', historyItem.paidAt],
            ['odd', 'paypal', 'EUR', 42, 'Retired', historyItem.paidAt],
            ['blank', '', 'USD', null, '', historyItem.paidAt],
            ['nodate', 'stripe', 'USD', 1000, '', null],
        ],
    );
});
test('hasMorePurchases probes without requiring a normalized payment row', async t => {
    const calls = response(t, [{ broken: true }]);

    assert.equal(await paymentApi.hasMorePurchases({ ...options, offset: 10 }), true);
    assert.deepEqual(calls[0].params, { limit: 1, offset: 10 });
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
    assert.equal(count, 1);
});
test('SSE reconnects sequentially and abort cancels the next reconnect without AbortSignal.any', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    setAccessToken('test');
    const urls = [];
    const session = new AbortController();

    t.mock.method(instance, 'get', async (url, config) => {
        assert.equal(config.headers.Authorization, 'Bearer test');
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
        () => {},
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
    assert.deepEqual(urls, ['/api/v1/billing/events?orderId=id%2Fx']);
    t.mock.timers.tick(2000);
    await flush();
    assert.equal(reads, 1);
    t.mock.timers.tick(2000);
    assert.equal(urls.length, 2);
    session.abort();
    t.mock.timers.tick(60000);
    stop();
    assert.equal(urls.length, 2);
});

test('checkout validates all fields, provider and six statuses independently of history', () => {
    [
        'queued',
        'pending',
        'reconciliation_required',
        'succeeded',
        'failed',
        'canceled',
    ].forEach(status => {
        assert.equal(parseCheckout({ ...snapshot, status }, pending).status, status);
        assert.equal(
            isTerminal(status),
            ['succeeded', 'failed', 'canceled'].includes(status),
        );
    });
    [
        { orderId: crypto.randomUUID() },
        { provider: 'yookassa' },
        { status: 'processing' },
        { amount: null },
        { amount: 10.5 },
        { paymentId: undefined },
        { currency: 'EUR' },
        { autoRenew: 'yes' },
        { checkoutUrl: undefined },
    ].forEach(change => {
        assert.equal(parseCheckout({ ...snapshot, ...change }, pending), null);
    });
    assert.equal(
        parseCheckout({ ...snapshot, autoRenew: true }, pending)?.autoRenew,
        true,
    );
});
test('history and receipt pagination have separate limit and offset keys', async t => {
    const params = { limit: 100, offset: 200 };
    const calls = response(t, []);

    await Promise.all(
        [paymentApi.getPurchases, paymentApi.getReceipts].map(fn =>
            fn({ ...options, params }),
        ),
    );
    calls.forEach(call => assert.deepEqual(call.params, params));
    assert.notDeepEqual(
        paymentQueryKeys.purchases(params),
        paymentQueryKeys.purchases({ limit: 100, offset: 0 }),
    );
});
const flush = () =>
    new Promise(resolve => {
        setImmediate(resolve);
    });

function streamFixture(t) {
    setAccessToken('fixture');
    const connections = [];

    t.mock.method(instance, 'get', async (url, { signal }) => {
        const stream = new ReadableStream({
            start(controller) {
                connections.push({
                    signal,
                    emit: value =>
                        controller.enqueue(
                            new TextEncoder().encode(
                                `data: ${JSON.stringify(value)}\n\n`,
                            ),
                        ),
                });
                signal.addEventListener('abort', () => controller.close(), {
                    once: true,
                });
            },
        });

        return { headers: { 'content-type': 'text/event-stream' }, data: stream };
    });
    Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        value: {
            getItem: key =>
                key.startsWith('inctagram:payment:v4:') ? JSON.stringify(pending) : null,
        },
    });
    t.after(() => Reflect.deleteProperty(globalThis, 'localStorage'));

    return connections;
}
test('SSE rotates after 60 seconds and reconciles on reconnect', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const streams = streamFixture(t);
    const session = new AbortController();
    const check = t.mock.fn();

    observeCheckout(pending.orderId, () => {}, check, session.signal);
    await flush();
    t.mock.timers.tick(59999);
    assert.equal(streams.length, 1);
    t.mock.timers.tick(1);
    await flush();
    t.mock.timers.tick(1);
    await flush();
    assert.equal(streams[0].signal.aborted, true);
    assert.equal(streams.length, 2);
    assert.equal(check.mock.callCount(), 1);
    session.abort();
    assert.equal(streams[1].signal.aborted, true);
});
test('reconciliation polls one order, survives errors and stops on terminal SSE, ignoring late GET', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const streams = streamFixture(t);
    const session = new AbortController();
    const pendingRead = Promise.withResolvers();
    let count = 0;

    t.mock.method(subscriptionApi, 'getCheckout', async id => {
        assert.equal(id, pending.orderId);
        count += 1;
        if (count === 1) return { ...snapshot, status: 'reconciliation_required' };
        if (count === 2) throw new Error('offline');

        return pendingRead.promise;
    });
    const updates = [];
    const errors = [];
    const watcher = monitorCheckout(
        pending,
        session.signal,
        null,
        value => updates.push(value),
        error => errors.push(error),
        undefined,
        5000,
    );

    await flush();
    t.mock.timers.tick(5000);
    await flush();
    assert.equal(errors.length, 1);
    t.mock.timers.tick(5000);
    await flush();
    watcher.read();
    assert.equal(count, 3);
    streams[0].emit({ ...snapshot, orderId: crypto.randomUUID(), status: 'succeeded' });
    streams[0].emit({ ...snapshot, status: 'processing' });
    streams[0].emit({ ...snapshot, checkoutUrl: 'https://checkout.example/pay' });
    streams[0].emit({ ...snapshot, status: 'succeeded' });
    streams[0].emit({ ...snapshot, status: 'failed' });
    await flush();
    pendingRead.resolve(snapshot);
    await flush();
    t.mock.timers.tick(60000);
    await flush();
    assert.equal(count, 3);
    assert.equal(streams.length, 1);
    assert.deepEqual(
        updates.map(value => value.status),
        ['reconciliation_required', 'succeeded'],
    );
    assert.equal(updates[1].checkoutUrl, null);
    assert.equal(streams[0].signal.aborted, true);
});

test('snapshot rules protect links, terminal results and separate reconciliation from checkout progress', () => {
    const linked = { ...snapshot, checkoutUrl: 'https://checkout.example/pay' };
    const queued = { ...snapshot, status: 'queued' };
    const verifying = { ...snapshot, status: 'reconciliation_required' };

    ['event', 'read', 'late'].forEach(source => {
        assert.equal(checkoutDecision(linked, queued, source), 'ignore');
        assert.equal(checkoutDecision(linked, snapshot, source), 'verify');
        assert.equal(checkoutDecision(linked, { ...linked }, source), 'ignore');
    });
    assert.equal(checkoutDecision(linked, snapshot, 'verification'), 'accept');
    assert.equal(checkoutDecision(linked, verifying, 'event'), 'accept');
    assert.equal(checkoutDecision(verifying, linked, 'event'), 'verify');
    assert.equal(checkoutDecision(verifying, linked, 'read'), 'accept');
    assert.equal(checkoutDecision(queued, linked, 'event'), 'accept');
    assert.equal(checkoutDecision(snapshot, linked, 'read'), 'accept');
    assert.equal(
        checkoutDecision(snapshot, { ...snapshot, autoRenew: true }, 'event'),
        'verify',
    );
    assert.equal(
        checkoutDecision(snapshot, { ...snapshot, amount: 12500 }, 'event'),
        'verify',
    );
    assert.equal(
        checkoutDecision(snapshot, { ...snapshot, autoRenew: true }, 'verification'),
        'accept',
    );
    assert.equal(
        checkoutDecision(queued, { ...linked, orderId: crypto.randomUUID() }, 'event'),
        'ignore',
    );
    ['succeeded', 'canceled', 'failed'].forEach(status => {
        const terminal = { ...snapshot, status };

        assert.equal(checkoutDecision(linked, terminal, 'late'), 'accept');
        [
            snapshot,
            queued,
            verifying,
            terminal,
            { ...snapshot, status: 'succeeded' },
        ].forEach(next => {
            assert.equal(checkoutDecision(terminal, next, 'event'), 'ignore');
        });
    });
});

test('overlapping GET and SSE keep the link, verify ambiguous loss once and deliver success once', async t => {
    const streams = streamFixture(t);
    const session = new AbortController();
    const linked = { ...snapshot, checkoutUrl: 'https://checkout.example/pay' };
    const queued = { ...snapshot, status: 'queued' };
    const first = Promise.withResolvers();
    const confirm = Promise.withResolvers();
    const reads = [first.promise, confirm.promise, snapshot, snapshot, snapshot];
    const get = t.mock.method(subscriptionApi, 'getCheckout', async () => reads.shift());
    const updates = [];
    const watch = monitorCheckout(
        pending,
        session.signal,
        null,
        value => updates.push(value),
        assert.fail,
    );
    const [stream] = streams;

    stream.emit(linked);
    stream.emit({ ...linked });
    await flush();
    first.resolve(queued);
    await flush();
    stream.emit(queued);
    stream.emit(snapshot);
    stream.emit(snapshot);
    await flush();
    assert.deepEqual(updates, [linked]);
    assert.equal(get.mock.callCount(), 2);
    confirm.resolve(linked);
    await flush();
    assert.deepEqual(updates, [linked]);
    await watch.read();
    await flush();
    assert.equal(updates.at(-1).checkoutUrl, null);
    assert.equal(get.mock.callCount(), 4);
    stream.emit(linked);
    stream.emit(linked);
    await flush();
    assert.equal(get.mock.callCount(), 5);
    assert.deepEqual(updates, [linked, snapshot]);
    const done = { ...snapshot, status: 'succeeded' };

    stream.emit(done);
    stream.emit(done);
    stream.emit(queued);
    await flush();
    assert.deepEqual(updates, [linked, snapshot, done]);
    assert.equal(stream.signal.aborted, true);
});

test('a replaced attempt and a stopped session both ignore late HTTP responses', async t => {
    const streams = streamFixture(t);
    const response = Promise.withResolvers();
    const session = new AbortController();
    const get = t.mock.method(subscriptionApi, 'getCheckout', () => response.promise);
    const update = t.mock.fn();

    monitorCheckout(pending, session.signal, null, update, assert.fail);
    const [stream] = streams;

    const replacement = JSON.stringify({
        ...pending,
        requestId: crypto.randomUUID(),
        orderId: crypto.randomUUID(),
    });

    localStorage.getItem = key =>
        key.startsWith('inctagram:payment:v4:') ? replacement : null;
    stream.emit({ ...snapshot, status: 'succeeded' });
    await flush();
    assert.equal(update.mock.callCount(), 0);
    session.abort();
    assert.equal(get.mock.calls[0].arguments[1].aborted, true);
    assert.equal(stream.signal.aborted, true);
    response.resolve({ ...snapshot, status: 'succeeded' });
    await flush();
    assert.equal(update.mock.callCount(), 0);
});

const linkA = 'https://checkout.example/A';
const linkB = 'https://checkout.example/B';
const linkC = 'https://checkout.example/C';
const linked = checkoutUrl => ({ ...snapshot, checkoutUrl });

async function linkMonitor(t) {
    const streams = streamFixture(t);
    const session = new AbortController();
    const initial = linked(linkA);
    const verification = [];
    const usableAtRead = [];
    let watch;
    const updates = [];
    const errors = [];
    const pendingGets = [];
    let active = 0;
    let peak = 0;
    const get = t.mock.method(subscriptionApi, 'getCheckout', async () => {
        const work = Promise.withResolvers();

        if (watch) usableAtRead.push(watch.canUse(initial));
        pendingGets.push(work);
        active += 1;
        peak = Math.max(peak, active);
        try {
            return await work.promise;
        } finally {
            active -= 1;
        }
    });

    watch = monitorCheckout(
        pending,
        session.signal,
        initial,
        value => updates.push(value),
        err => errors.push(err),
        state => verification.push(state),
    );
    const reply = async value => {
        const next = pendingGets.shift();

        assert.ok(next, 'expected a checkout GET');
        if (value instanceof Error) next.reject(value);
        else next.resolve(value && typeof value === 'object' ? value : linked(value));
        await flush();
    };
    const emit = async (...links) => {
        links.forEach(url => streams.at(-1).emit(linked(url)));
        await flush();
    };
    const verify = (url, count) => {
        assert.equal(get.mock.callCount(), count);
        assert.equal(peak, 1);
        assert.equal(active, 0);
        assert.equal((updates.at(-1) ?? linked(linkA)).checkoutUrl, url);
    };

    t.after(() => session.abort());
    await reply(linkA);

    return {
        watch,
        streams,
        updates,
        errors,
        reply,
        emit,
        verify,
        get,
        initial,
        verification,
        usableAtRead,
        session,
    };
}

test('a live guard rejects stale handlers before GET starts and throughout sequential term checks', async t => {
    const {
        initial,
        streams,
        watch,
        updates,
        reply,
        verify,
        get,
        verification,
        usableAtRead,
    } = await linkMonitor(t);
    const b = { ...initial, amount: 12500 };
    const c = { ...b, autoRenew: true, checkoutUrl: linkC };

    assert.equal(watch.canUse(initial), true);
    streams[0].emit(b);
    await flush();
    streams[0].emit(c);
    streams[0].emit(c);
    await flush();
    assert.equal(watch.read(), watch.read());
    assert.equal(get.mock.callCount(), 2);
    await reply(b);
    assert.deepEqual(usableAtRead, [false, false]);
    assert.deepEqual(updates, []);
    assert.deepEqual(verification, ['checking']);
    assert.equal(watch.canUse(initial), false);
    await reply(c);
    verify(linkC, 3);
    assert.deepEqual(updates, [c]);
    assert.deepEqual(verification, ['checking', 'idle']);
    assert.equal(watch.canUse(initial), false);
    assert.equal(watch.canUse(updates[0]), true);
});

test('invalid, stale and timed out checks stay blocked until a valid manual response', async t => {
    const { initial, watch, reply, emit, verification, errors, verify } =
        await linkMonitor(t);

    await emit(linkB);
    await reply({ ...initial, amount: -1 });
    assert.equal(verification.at(-1), 'failed');
    assert.equal(watch.canUse(initial), false);
    watch.read();
    assert.equal(verification.at(-1), 'checking');
    await reply({ ...initial, status: 'queued' });
    assert.equal(verification.at(-1), 'failed');
    watch.read();
    await reply(new Error('timeout'));
    assert.equal(verification.at(-1), 'failed');
    assert.equal(watch.canUse(initial), false);
    assert.equal(errors.length, 3);
    watch.read();
    await reply(linkA);
    assert.equal(verification.at(-1), 'idle');
    assert.equal(watch.canUse(initial), true);
    assert.equal(errors.at(-1), null);
    verify(linkA, 5);
});

test('ending a session aborts verification and discards the queued candidate', async t => {
    const { initial, watch, session, get, emit, reply, updates, verify } =
        await linkMonitor(t);

    await emit(linkB, linkC);
    session.abort();
    assert.equal(get.mock.calls[1].arguments[1].aborted, true);
    await reply(linkB);
    assert.equal(watch.canUse(initial), false);
    assert.deepEqual(updates, []);
    verify(linkA, 2);
});

[null, linkB].forEach(first => {
    test(`verification confirming A must not suppress a later B after ${first}`, async t => {
        const { emit, reply, verify } = await linkMonitor(t);

        await emit(first, first, first);
        await reply(linkA);
        verify(linkA, 2);
        await emit(linkB);
        await reply(linkB);
        verify(linkB, 3);
    });
});
test('C supersedes B during verification and queues just one follow-up GET', async t => {
    const { emit, reply, updates, verify } = await linkMonitor(t);

    await emit(linkB);
    await emit(linkC, linkC, linkC);
    await reply(linkB);
    assert.deepEqual(updates, []);
    await reply(linkC);
    verify(linkC, 3);
});
test('a verification already matching C consumes the queued conflict', async t => {
    const { emit, reply, verify } = await linkMonitor(t);

    await emit(linkB);
    await emit(linkC, linkC);
    await reply(linkC);
    verify(linkC, 2);
});
test('confirmed withdrawal resists replay of A and accepts a verified new URL', async t => {
    const { emit, reply, verify } = await linkMonitor(t);

    await emit(null);
    await reply(null);
    verify(null, 2);
    await emit(linkA);
    await reply(null);
    verify(null, 3);
    await emit(linkC);
    await reply(linkC);
    verify(linkC, 4);
});
test('verification error allows later SSE conflicts and successful manual checks', async t => {
    const { emit, reply, verify, watch, errors } = await linkMonitor(t);

    await emit(linkB);
    await reply(new Error('offline'));
    verify(linkA, 2);
    await emit(linkC);
    await reply(linkC);
    verify(linkC, 3);
    await emit(null);
    await reply(new Error('offline'));
    const manual = watch.read();

    await reply(linkC);
    await manual;
    verify(linkC, 5);
    assert.equal(errors.at(-1), null);
});
test('terminal SSE cancels queued verification and rejects late responses', async t => {
    const { emit, reply, updates, verify, streams } = await linkMonitor(t);

    await emit(linkB);
    await emit(linkC);
    streams[0].emit({ ...snapshot, status: 'succeeded' });
    streams[0].emit({ ...snapshot, status: 'succeeded' });
    await flush();
    await reply(linkB);
    verify(null, 2);
    assert.deepEqual(
        updates.map(value => value.status),
        ['succeeded'],
    );
    assert.equal(streams[0].signal.aborted, true);
});
test('a conflict during SSE reconnect is checked after the in-flight GET', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const { emit, reply, verify, streams } = await linkMonitor(t);

    t.mock.timers.tick(60000);
    await flush();
    t.mock.timers.tick(1);
    await flush();
    assert.equal(streams.length, 2);
    await emit(linkC);
    await reply(linkA);
    await reply(linkC);
    verify(linkC, 3);
});

const unauthorized = () =>
    new AxiosError('Unauthorized', AxiosError.ERR_BAD_REQUEST, undefined, undefined, {
        status: 401,
        statusText: 'Unauthorized',
        headers: {},
        config: {},
        data: {},
    });

async function restoredMonitor(t, attempt = { ...pending, confirmedPrice: 10 }) {
    const streams = streamFixture(t);

    globalThis.localStorage.getItem = key =>
        key.startsWith('inctagram:payment:v4:') ? JSON.stringify(attempt) : null;
    const session = new AbortController();
    const verification = [];
    const updates = [];
    const errors = [];
    const pendingGets = [];
    let active = 0;
    let peak = 0;
    const get = t.mock.method(subscriptionApi, 'getCheckout', async () => {
        const work = Promise.withResolvers();

        pendingGets.push(work);
        active += 1;
        peak = Math.max(peak, active);
        try {
            return await work.promise;
        } finally {
            active -= 1;
        }
    });

    const watch = monitorCheckout(
        attempt,
        session.signal,
        null,
        value => updates.push(value),
        err => errors.push(err),
        state => verification.push(state),
    );
    const reply = async value => {
        const next = pendingGets.shift();

        assert.ok(next, 'expected a checkout GET');
        if (value instanceof Error) next.reject(value);
        else next.resolve(value);
        await flush();
    };
    const emit = async event => {
        streams.at(-1).emit(event);
        await flush();
    };

    t.after(() => session.abort());
    await flush();

    return {
        watch,
        streams,
        updates,
        errors,
        reply,
        emit,
        get,
        verification,
        peak,
        session,
    };
}

const restoredPay = 'https://checkout.example/pay';
const restoredEvent = patch => ({
    ...snapshot,
    checkoutUrl: restoredPay,
    ...patch,
});

test('a restored order accepts a matching first SSE without extra verification', async t => {
    const { watch, emit, reply, get, verification, updates, peak } =
        await restoredMonitor(t);
    const event = restoredEvent();

    assert.equal(get.mock.callCount(), 1);
    await emit(event);
    assert.deepEqual(verification, []);
    assert.deepEqual(updates, [event]);
    assert.equal(watch.canUse(updates[0]), true);
    await reply(event);
    assert.equal(get.mock.callCount(), 1);
    assert.equal(peak, 1);
    assert.equal(watch.canUse(updates[0]), true);
});

[
    ['amount', { amount: 12500 }],
    ['autoRenew', { autoRenew: true }],
    ['currency', { currency: 'RUB' }],
].forEach(([field, patch]) => {
    test(`a restored order verifies the first SSE ${field} mismatch before payment`, async t => {
        const { watch, emit, reply, get, verification, updates, peak } =
            await restoredMonitor(t);
        const event = restoredEvent(patch);

        assert.equal(get.mock.callCount(), 1);
        await emit(event);
        assert.deepEqual(verification, ['checking']);
        assert.deepEqual(updates, []);
        assert.equal(watch.canUse(event), false);
        assert.equal(get.mock.callCount(), 1);
        await reply(event);
        assert.deepEqual(updates, [event]);
        assert.deepEqual(verification, ['checking', 'idle']);
        assert.equal(watch.canUse(updates[0]), true);
        assert.equal(get.mock.callCount(), 1);
        assert.equal(peak, 1);
    });
});

test('a restored order keeps payment blocked after a GET error until a manual retry', async t => {
    const { watch, emit, reply, get, verification, updates, peak } =
        await restoredMonitor(t);
    const event = restoredEvent({ amount: 12500 });

    await emit(event);
    await reply(new Error('offline'));
    assert.equal(verification.at(-1), 'checking');
    assert.equal(get.mock.callCount(), 2);
    await reply(new Error('offline'));
    assert.equal(verification.at(-1), 'failed');
    assert.equal(watch.canUse(event), false);
    assert.deepEqual(updates, []);
    watch.read();
    assert.equal(verification.at(-1), 'checking');
    await reply(event);
    assert.deepEqual(verification, ['checking', 'failed', 'checking', 'idle']);
    assert.equal(watch.canUse(updates[0]), true);
    assert.equal(peak, 1);
});

test('terminal SSE during restored verification is accepted without another GET', async t => {
    const { emit, reply, get, verification, updates, streams } = await restoredMonitor(t);
    const event = restoredEvent({ amount: 12500 });
    const done = { ...snapshot, status: 'succeeded' };

    await emit(event);
    assert.deepEqual(verification, ['checking']);
    streams[0].emit(done);
    await flush();
    assert.deepEqual(
        updates.map(value => value.status),
        ['succeeded'],
    );
    assert.equal(verification.at(-1), 'idle');
    assert.equal(get.mock.callCount(), 1);
    assert.equal(streams[0].signal.aborted, true);
    await reply(event);
    assert.equal(get.mock.callCount(), 1);
    assert.deepEqual(
        updates.map(value => value.status),
        ['succeeded'],
    );
});

test('repeated unauthorized verification failures recover after a successful GET', async t => {
    const { watch, emit, reply, get, verification, updates, streams, peak } =
        await restoredMonitor(t);
    const event = restoredEvent({ amount: 12500, autoRenew: true });

    await emit(event);
    await reply(unauthorized());
    assert.equal(verification.at(-1), 'failed');
    assert.equal(watch.canUse(event), false);
    assert.equal(streams[0].signal.aborted, true);
    watch.read();
    assert.equal(verification.at(-1), 'checking');
    assert.equal(streams.filter(stream => !stream.signal.aborted).length, 0);
    await reply(unauthorized());
    assert.equal(verification.at(-1), 'failed');
    assert.equal(watch.canUse(event), false);
    assert.equal(streams.filter(stream => !stream.signal.aborted).length, 0);
    watch.read();
    assert.equal(verification.at(-1), 'checking');
    await reply(event);
    assert.deepEqual(verification, [
        'checking',
        'failed',
        'checking',
        'failed',
        'checking',
        'idle',
    ]);
    assert.deepEqual(updates, [event]);
    assert.equal(watch.canUse(updates[0]), true);
    assert.equal(get.mock.callCount(), 3);
    assert.equal(peak, 1);
    assert.equal(streams.filter(stream => !stream.signal.aborted).length, 1);
});
test('manual reads share a GET and distinguish an unchanged status from an error', async t => {
    const { watch, reply, verify } = await linkMonitor(t);
    const first = watch.read();

    assert.equal(first, watch.read());
    await reply(linkA);
    assert.deepEqual(await first, { outcome: 'ok', status: 'pending' });
    const retry = watch.read();

    await reply(new Error('offline'));
    assert.deepEqual(await retry, { outcome: 'error', status: 'pending' });
    verify(linkA, 3);
});

test('manual reads distinguish stale orders, stopped monitors and ended sessions', async t => {
    const { watch, reply, session, updates } = await linkMonitor(t);
    const stale = watch.read();

    await reply({ ...snapshot, status: 'queued' });
    assert.equal((await stale).outcome, 'stale');
    const interrupted = watch.read();

    watch.stop();
    await reply(linkA);
    assert.equal((await interrupted).outcome, 'aborted');
    session.abort();
    assert.equal((await watch.read()).outcome, 'ended');
    assert.deepEqual(updates, []);
});

test('manual reads wait for the existing verification GET before reporting new terms', async t => {
    const { watch, reply, verify } = await linkMonitor(t);
    const manual = watch.read();

    await reply(linkB);
    await reply({ ...linked(linkB), status: 'reconciliation_required' });
    assert.deepEqual(await manual, { outcome: 'ok', status: 'reconciliation_required' });
    verify(linkB, 3);
});
