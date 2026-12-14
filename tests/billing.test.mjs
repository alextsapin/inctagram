import assert from 'node:assert/strict';
import { getEventListeners } from 'node:events';
import { existsSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { after, afterEach, beforeEach, test } from 'node:test';

import { createElement } from 'react';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';

const src = new URL('../src/', import.meta.url);
const offlineApi = new URL(
    'data:text/javascript,export const instance = new Proxy({}, { get() { throw Error("Unexpected HTTP call"); } });',
);
const queryOptions = new URL(
    'data:text/javascript,export const useQuery = options => options;',
);

// Load the real entity entry points with the app's TypeScript paths.
const hooks = registerHooks({
    resolve(specifier, context, nextResolve) {
        const parent = new URL(context.parentURL ?? import.meta.url);

        if (!parent.href.startsWith(src.href)) return nextResolve(specifier, context);

        if (specifier === '@/shared/api') {
            return { url: offlineApi.href, shortCircuit: true };
        }

        if (
            specifier === '@tanstack/react-query' &&
            parent.pathname.endsWith('/useCheckoutStatus.ts')
        ) {
            return { url: queryOptions.href, shortCircuit: true };
        }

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

const loadBilling = version => {
    const search = version ? `?version=${version}` : '';

    return Promise.all([
        import(new URL(`entities/subscription/index.ts${search}`, src)),
        import(new URL(`entities/payment/index.ts${search}`, src)),
        import(new URL(`shared/api/mocks/billing.ts${search}`, src)),
    ]);
};

const [
    {
        subscriptionApi,
        CheckoutCreationRejected,
        clearPaymentSession,
        enterBillingSession,
        formatSubscriptionType,
        getCheckoutSessionSignal,
        plansApi,
        paymentMethodsApi,
        isMockCheckoutUrl,
        subscribeToMockBillingEvents,
        subscriptionQueryKeys,
        planQueryKeys,
        paymentMethodQueryKeys,
        useCancelSubscription,
        useCheckoutStatus: readCheckoutQueryOptions,
    },
    { paymentApi, paymentQueryKeys },
    billing,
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

const billingPrefix = 'inctagram:billing:';
const stateKey = `${billingPrefix}state`;
const now = Date.parse('2026-01-05T12:00:00Z');
const networkDelay = 400;
const day = 24 * 60 * 60 * 1000;
const dto = { planId: 'weekly', paymentMethodId: 'stripe' };
const page = { page: 1, pageSize: 10 };
let storage;
let storageBlocked;

beforeEach(t => {
    t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now });
    storage = new Map();
    storageBlocked = false;

    Object.defineProperty(globalThis, 'sessionStorage', {
        configurable: true,
        get() {
            if (storageBlocked) throw new DOMException('Blocked', 'SecurityError');

            return {
                getItem: key => storage.get(key) ?? null,
                setItem: (key, value) => storage.set(key, value),
                removeItem: key => storage.delete(key),
            };
        },
    });
});

afterEach(() => {
    storageBlocked = false;
    billing.clearBillingMocks();
    Reflect.deleteProperty(globalThis, 'sessionStorage');
});

const seed = (key, value) => storage.set(`${billingPrefix}${key}`, JSON.stringify(value));
const readState = () => JSON.parse(storage.get(stateKey));
const seedNoSubscription = () =>
    seed('state', { checkouts: {}, subscription: { subscription: null }, payments: [] });
const subscription = (endsAt, changes = {}) => ({
    id: 'subscription-fixture',
    planId: 'weekly',
    status: 'ACTIVE',
    startsAt: new Date(now - day).toISOString(),
    endsAt: new Date(endsAt).toISOString(),
    nextPaymentAt: new Date(endsAt).toISOString(),
    canCancel: true,
    ...changes,
});

const respond = (t, response) => {
    t.mock.timers.tick(networkDelay);

    return response;
};
const settle = async t => {
    t.mock.timers.tick(billing.MOCK_PAYMENT_PROCESSING_MS);
    await Promise.resolve();
};
const create = t => respond(t, subscriptionApi.createCheckout(dto));
const status = (t, id) => respond(t, subscriptionApi.getCheckoutStatus(id));
const current = t => respond(t, subscriptionApi.getCurrentSubscription());
const payments = t => respond(t, paymentApi.getMyPayments(page));
const cancel = t => respond(t, subscriptionApi.cancelSubscription());

const testWithoutAbortSignalAny = (name, run) =>
    test(name, async t => {
        const any = Object.getOwnPropertyDescriptor(AbortSignal, 'any');

        Reflect.deleteProperty(AbortSignal, 'any');
        t.after(() => {
            if (any) Object.defineProperty(AbortSignal, 'any', any);
        });
        assert.equal(typeof AbortSignal.any, 'undefined');
        await run(t);
    });

testWithoutAbortSignalAny(
    'an already aborted request cannot start checkout',
    async () => {
        const controller = new AbortController();

        controller.abort();
        await assert.rejects(
            subscriptionApi.createCheckout(dto, 'aborted', controller.signal),
            {
                name: 'AbortError',
            },
        );
        assert.equal(storage.has(stateKey), false);
        assert.equal(getEventListeners(controller.signal, 'abort').length, 0);
    },
);

testWithoutAbortSignalAny(
    'request abort removes the listener and cancels the delayed write',
    async sub => {
        const controller = new AbortController();
        const pending = subscriptionApi.createCheckout(
            dto,
            'request-abort',
            controller.signal,
        );
        const rejected = assert.rejects(pending, { name: 'AbortError' });

        assert.equal(getEventListeners(controller.signal, 'abort').length, 1);
        controller.abort();
        await rejected;
        sub.mock.timers.tick(networkDelay);
        assert.equal(storage.has(stateKey), false);
        assert.equal(getEventListeners(controller.signal, 'abort').length, 0);
    },
);

testWithoutAbortSignalAny(
    'session abort cancels a request whose own signal is still active',
    async sub => {
        const controller = new AbortController();
        const pending = subscriptionApi.createCheckout(
            dto,
            'session-abort',
            controller.signal,
        );
        const rejected = assert.rejects(pending, { name: 'AbortError' });

        clearPaymentSession();
        await rejected;
        sub.mock.timers.tick(networkDelay);
        assert.equal(controller.signal.aborted, false);
        assert.equal(storage.has(stateKey), false);
        assert.equal(getEventListeners(controller.signal, 'abort').length, 0);
    },
);

testWithoutAbortSignalAny(
    'abort between timer completion and the write still rejects',
    async sub => {
        const controller = new AbortController();
        const pending = subscriptionApi.createCheckout(
            dto,
            'late-abort',
            controller.signal,
        );
        const rejected = assert.rejects(pending, { name: 'AbortError' });

        sub.mock.timers.tick(networkDelay);
        assert.equal(getEventListeners(controller.signal, 'abort').length, 0);
        controller.abort();
        await rejected;
        assert.equal(storage.has(stateKey), false);
    },
);

testWithoutAbortSignalAny(
    'aborting after completion leaves the completed checkout intact',
    async sub => {
        seedNoSubscription();
        const controller = new AbortController();
        const result = await respond(
            sub,
            subscriptionApi.createCheckout(dto, 'completed', controller.signal),
        );

        assert.equal(getEventListeners(controller.signal, 'abort').length, 0);
        controller.abort();
        assert.deepEqual(Object.keys(readState().checkouts), [result.checkoutId]);
    },
);

testWithoutAbortSignalAny(
    'repeated cleanup cancels old work and leaves the new session usable',
    async sub => {
        const oldSignal = getCheckoutSessionSignal();
        const pending = subscriptionApi.createCheckout(dto, 'old-session', oldSignal);
        const rejected = assert.rejects(pending, { name: 'AbortError' });

        clearPaymentSession();
        clearPaymentSession();
        await rejected;
        assert.equal(oldSignal.aborted, true);
        assert.equal(getCheckoutSessionSignal().aborted, false);
        seedNoSubscription();
        const fresh = await respond(
            sub,
            subscriptionApi.createCheckout(
                dto,
                'fresh-session',
                getCheckoutSessionSignal(),
            ),
        );

        assert.deepEqual(Object.keys(readState().checkouts), [fresh.checkoutId]);
    },
);

test('returns no subscription and allows purchase', async t => {
    seedNoSubscription();

    assert.deepEqual(await current(t), { subscription: null, canPurchase: true });
});

test('returns the default active subscription and disables purchase', async t => {
    const result = await current(t);

    assert.equal(result.subscription.status, 'ACTIVE');
    assert.equal(result.canPurchase, false);
});

test('rejects checkout when the account already has an active subscription', async t => {
    await assert.rejects(create(t), /Subscription purchase is not available/);
    assert.deepEqual(readState().checkouts, {});
});

test('only one of two concurrent checkout requests succeeds', async t => {
    seedNoSubscription();

    const outcomes = await respond(
        t,
        Promise.allSettled([
            subscriptionApi.createCheckout(dto),
            subscriptionApi.createCheckout(dto),
        ]),
    );

    assert.equal(outcomes[0].status, 'fulfilled');
    assert.equal(outcomes[1].status, 'rejected');
    assert.match(outcomes[1].reason.message, /already pending/);
    assert.equal(Object.keys(readState().checkouts).length, 1);
});

test('checkout IDs are unique even when purchase attempts begin at the same time', async t => {
    seedNoSubscription();

    const plan = billing.MOCK_PLANS[0];
    const method = billing.MOCK_PAYMENT_METHODS[0];
    const startedAt = Date.now();
    const first = billing.createBillingCheckout(plan, method, false);

    await settle(t);
    assert.equal(readState().checkouts[first].status, 'FAILED');

    t.mock.timers.setTime(startedAt);
    const second = billing.createBillingCheckout(plan, method, true);

    assert.equal(Date.now(), startedAt);
    assert.notEqual(first, second);
    assert.deepEqual(Object.keys(readState().checkouts), [first, second]);
});

test('creates a checkoutUrl and reports initial PENDING', async t => {
    seedNoSubscription();

    const { checkoutId, checkoutUrl } = await create(t);

    assert.equal(checkoutUrl, `/mock-checkout/${checkoutId}`);
    assert.equal(isMockCheckoutUrl(checkoutUrl), true);
    assert.deepEqual(await status(t, checkoutId), { status: 'PENDING' });
});

test('creates an active subscription and one payment without querying checkout status', async t => {
    seedNoSubscription();

    const { checkoutId } = await create(t);

    await settle(t);

    assert.equal((await current(t)).subscription.planId, 'weekly');
    assert.equal((await payments(t)).totalCount, 1);
    assert.deepEqual(await status(t, checkoutId), { status: 'PAID' });
});

test('failed payment leaves subscription and history empty and allows a successful retry', async t => {
    seedNoSubscription();

    const [plan] = billing.MOCK_PLANS;
    const [method] = billing.MOCK_PAYMENT_METHODS;
    const failed = billing.createBillingCheckout(plan, method, false);
    const received = [];

    subscribeToMockBillingEvents(event => received.push(event));

    await settle(t);

    assert.deepEqual(received, [
        { type: 'payment.status.changed', checkoutId: failed, status: 'FAILED' },
    ]);
    assert.deepEqual(await status(t, failed), { status: 'FAILED' });
    assert.deepEqual(await current(t), { subscription: null, canPurchase: true });
    assert.equal((await payments(t)).totalCount, 0);

    const retry = await create(t);

    await settle(t);
    assert.deepEqual(await status(t, retry.checkoutId), { status: 'PAID' });
    assert.equal((await payments(t)).totalCount, 1);
});

test('a checkout can stay PENDING beyond 20 seconds while processing continues', async t => {
    seedNoSubscription();

    const { checkoutId } = await create(t);
    const state = readState();

    state.checkouts[checkoutId].settlesAt += 60_000;
    seed('state', state);

    t.mock.timers.tick(25_000);
    assert.deepEqual(await status(t, checkoutId), { status: 'PENDING' });
    assert.equal((await payments(t)).totalCount, 0);

    t.mock.timers.tick(60_000);
    assert.deepEqual(await status(t, checkoutId), { status: 'PAID' });
});

test('timer and repeated status requests share one settled subscription and payment', async t => {
    seedNoSubscription();

    const { checkoutId } = await create(t);

    t.mock.timers.tick(billing.MOCK_PAYMENT_PROCESSING_MS - networkDelay);
    const statuses = await respond(
        t,
        Promise.all([
            subscriptionApi.getCheckoutStatus(checkoutId),
            subscriptionApi.getCheckoutStatus(checkoutId),
        ]),
    );
    const settled = await current(t);

    assert.deepEqual(statuses, [{ status: 'PAID' }, { status: 'PAID' }]);
    assert.deepEqual(await status(t, checkoutId), { status: 'PAID' });
    assert.deepEqual(await current(t), settled);
    assert.equal((await payments(t)).totalCount, 1);
});

test('completion cannot replace an existing subscription', async t => {
    seedNoSubscription();

    const { checkoutId } = await create(t);
    const active = subscription(now + day);

    billing.writeSubscriptionState({ subscription: active });
    await settle(t);

    assert.deepEqual(await status(t, checkoutId), { status: 'FAILED' });
    assert.deepEqual(await current(t), { subscription: active, canPurchase: false });
    assert.equal((await payments(t)).totalCount, 0);
});

test('captures price, currency, category, duration and provider before catalog changes', async t => {
    seedNoSubscription();

    const plan = { ...billing.MOCK_PLANS[1], price: 49.95, currency: 'EUR' };

    billing.writePlans([plan]);
    await create(t);

    billing.writePlans([
        {
            ...plan,
            subscriptionType: 'DAILY',
            price: 7,
            currency: 'RUB',
            durationDays: 1,
        },
    ]);
    billing.writePaymentMethods([
        { id: 'stripe', provider: 'YOOKASSA', name: 'Changed' },
    ]);
    await settle(t);

    const { subscription: active } = await current(t);
    const [record] = (await payments(t)).items;

    assert.equal(active.planId, plan.id);
    assert.equal(
        Date.parse(active.endsAt) - Date.parse(active.startsAt),
        plan.durationDays * day,
    );
    assert.equal(record.subscriptionEndsAt, active.endsAt);
    assert.equal(record.price, plan.price);
    assert.equal(record.currency, plan.currency);
    assert.equal(record.subscriptionType, plan.subscriptionType);
    assert.equal(record.paymentType, 'STRIPE');
});

test('checkout completes after plan and payment method are removed', async t => {
    seedNoSubscription();

    const { checkoutId } = await create(t);

    billing.writePlans([]);
    billing.writePaymentMethods([]);
    await settle(t);

    assert.deepEqual(await status(t, checkoutId), { status: 'PAID' });
    assert.equal((await payments(t)).items[0].price, 50);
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

    client.setQueryData(currentKey, await current(t));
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
    client.setQueryData(subscriptionQueryKeys.current(), await current(t));
    response.resolve();
    await pending;
    assert.equal(refresh.mock.callCount(), 0);
    assert.equal(
        client.getQueryState(subscriptionQueryKeys.current()).isInvalidated,
        false,
    );
});

test('cancels current subscription without ID and retains access until expiry', async t => {
    const before = (await current(t)).subscription;

    await cancel(t);
    const after = await current(t);

    assert.deepEqual(after, {
        subscription: {
            ...before,
            status: 'CANCELLED',
            nextPaymentAt: null,
            canCancel: false,
        },
        canPurchase: false,
    });
    await cancel(t);
    assert.deepEqual(await current(t), after);
    await assert.rejects(create(t), /Subscription purchase is not available/);
});

test('cancel without a subscription fails without creating demo data', async t => {
    await assert.rejects(cancel(t), /Subscription cannot be cancelled/);
    assert.equal(storage.has(stateKey), false);
});

test('cancel fails if the subscription cannot be cancelled', async t => {
    const active = subscription(now + day, { canCancel: false });

    seed('subscription', { subscription: active });

    await assert.rejects(cancel(t), /Subscription cannot be cancelled/);
    assert.deepEqual((await current(t)).subscription, active);
});

test('expired subscription returns null and allows a fresh purchase', async t => {
    seed('subscription', { subscription: subscription(now) });

    assert.deepEqual(await current(t), { subscription: null, canPurchase: true });
    assert.ok((await create(t)).checkoutId);
});

['ACTIVE', 'CANCELLED'].forEach(subscriptionStatus => {
    test(`cannot cancel an expired ${subscriptionStatus} subscription before reading it`, async t => {
        seed('subscription', {
            subscription: subscription(now, { status: subscriptionStatus }),
        });

        await assert.rejects(cancel(t), /Subscription cannot be cancelled/);
        assert.equal(storage.has(stateKey), false);
    });
});

test('empty plans are preserved and checkout rejects an unavailable plan', async t => {
    seed('plans', []);
    assert.deepEqual(await respond(t, plansApi.getPlans()), { items: [] });
    await assert.rejects(create(t), /Unknown plan/);
});

test('empty payment methods are preserved and checkout rejects an unavailable method', async t => {
    seed('payment-methods', []);
    assert.deepEqual(await respond(t, paymentMethodsApi.getPaymentMethods()), {
        items: [],
    });
    await assert.rejects(create(t), /Unknown payment method/);
});

test('empty payment history preserves pagination DTO', async t => {
    seed('payments', []);
    assert.deepEqual(await payments(t), {
        items: [],
        page: 1,
        pageSize: 10,
        pagesCount: 0,
        totalCount: 0,
    });
});

test('checkout status handles AbortSignal before and during the request', async t => {
    seedNoSubscription();

    const { checkoutId } = await create(t);
    const controller = new AbortController();
    const request = subscriptionApi.getCheckoutStatus(checkoutId, controller.signal);

    controller.abort();

    await assert.rejects(request, { name: 'AbortError' });
    await assert.rejects(
        subscriptionApi.getCheckoutStatus(checkoutId, controller.signal),
        { name: 'AbortError' },
    );
    assert.equal(readState().checkouts[checkoutId].status, 'PENDING');

    await settle(t);
    assert.deepEqual(await status(t, checkoutId), { status: 'PAID' });
});

test('logout aborts pending billing reads and writes and preserves unrelated keys', async t => {
    seedNoSubscription();

    const { checkoutId } = await create(t);
    const operations = Promise.allSettled([
        subscriptionApi.getCurrentSubscription(),
        subscriptionApi.createCheckout(dto),
        subscriptionApi.getCheckoutStatus(checkoutId),
        subscriptionApi.cancelSubscription(),
        plansApi.getPlans(),
        paymentMethodsApi.getPaymentMethods(),
        paymentApi.getMyPayments(page),
    ]);

    storage.set('unrelated', 'keep');
    billing.clearBillingMocks();
    await settle(t);

    const results = await operations;

    assert.ok(
        results.every(
            result => result.status === 'rejected' && result.reason.name === 'AbortError',
        ),
    );
    assert.deepEqual([...storage], [['unrelated', 'keep']]);
});

test('blocked storage supports billing in memory and logout discards pending writes', async t => {
    seedNoSubscription();
    await current(t);
    storageBlocked = true;

    const { checkoutId } = await create(t);

    assert.deepEqual(await status(t, checkoutId), { status: 'PENDING' });

    billing.clearBillingMocks();
    await settle(t);
    storageBlocked = false;

    await assert.rejects(status(t, checkoutId), /not found/);
    assert.equal((await current(t)).subscription.status, 'ACTIVE');
});

test('subscribers receive one final event, without manual status requests', async t => {
    seedNoSubscription();

    const received = [];
    const listener = event => received.push(event);

    subscribeToMockBillingEvents(listener);
    subscribeToMockBillingEvents(listener);
    const { checkoutId } = await create(t);

    await settle(t);
    assert.deepEqual(received, [
        { type: 'payment.status.changed', checkoutId, status: 'PAID' },
    ]);

    await status(t, checkoutId);
    await settle(t);
    assert.equal(received.length, 1);
});

test('unsubscribe releases the listener while payment still completes', async t => {
    seedNoSubscription();

    const received = [];
    const unsubscribe = subscribeToMockBillingEvents(event => received.push(event));
    const { checkoutId } = await create(t);

    unsubscribe();
    unsubscribe();

    await settle(t);
    assert.deepEqual(received, []);
    assert.deepEqual(await status(t, checkoutId), { status: 'PAID' });
});

test('logout clears checkout timers and listeners from the old session', async t => {
    seedNoSubscription();

    const received = [];

    subscribeToMockBillingEvents(event => received.push(event));
    await create(t);

    const clearTimer = t.mock.method(globalThis, 'clearTimeout');

    billing.clearBillingMocks();
    assert.equal(clearTimer.mock.callCount(), 1);

    await settle(t);
    assert.equal(storage.has(stateKey), false);
    seedNoSubscription();

    await create(t);
    await settle(t);
    assert.deepEqual(received, []);
    assert.equal((await payments(t)).totalCount, 1);
});

test('a pending checkout resumes on subscribe after a page reload', async t => {
    seedNoSubscription();

    const { checkoutId } = await create(t);
    const reloadTime = Date.now();

    t.mock.timers.reset();
    t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: reloadTime });

    const [reloaded, , reloadedBilling] = await loadBilling('reload');

    t.after(() => reloadedBilling.clearBillingMocks());

    const received = [];

    reloaded.subscribeToMockBillingEvents(event => received.push(event));

    await settle(t);
    assert.deepEqual(received, [
        { type: 'payment.status.changed', checkoutId, status: 'PAID' },
    ]);
    assert.deepEqual(
        await respond(t, reloaded.subscriptionApi.getCheckoutStatus(checkoutId)),
        { status: 'PAID' },
    );
    assert.equal(readState().payments.length, 1);
});

test('manual status recovers an overdue checkout after a page reload without subscribers', async t => {
    seedNoSubscription();

    const { checkoutId } = await create(t);
    const reloadTime = Date.now() + billing.MOCK_PAYMENT_PROCESSING_MS;

    t.mock.timers.reset();
    t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: reloadTime });

    const [reloaded, , reloadedBilling] = await loadBilling('overdue');

    t.after(() => reloadedBilling.clearBillingMocks());

    assert.deepEqual(
        await respond(t, reloaded.subscriptionApi.getCheckoutStatus(checkoutId)),
        { status: 'PAID' },
    );

    const received = [];

    reloaded.subscribeToMockBillingEvents(event => received.push(event));
    await settle(t);
    assert.deepEqual(received, []);
    assert.equal(readState().payments.length, 1);
});

test('legacy paid checkouts retain status and records, legacy incomplete checkouts fail safely', async t => {
    const payment = { id: 'historic-payment' };

    seed('checkouts', {
        paid: { paid: true, createdAt: now - day },
        pending: { createdAt: now - day },
    });
    seed('payments', [payment]);

    assert.deepEqual(await status(t, 'paid'), { status: 'PAID' });
    assert.deepEqual(await status(t, 'pending'), { status: 'FAILED' });
    assert.deepEqual((await payments(t)).items, [payment]);
    await assert.rejects(status(t, 'constructor'), /not found/);
});

test('public Query Keys identify the corresponding subscription and payment data', () => {
    assert.deepEqual(subscriptionQueryKeys.current(), ['subscriptions', 'current']);
    assert.deepEqual(subscriptionQueryKeys.checkout('first'), [
        'subscriptions',
        'checkout',
        'first',
    ]);
    assert.notDeepEqual(
        subscriptionQueryKeys.checkout('first'),
        subscriptionQueryKeys.checkout('second'),
    );
    assert.deepEqual(planQueryKeys.list(), ['plans', 'list']);
    assert.notDeepEqual(
        paymentMethodQueryKeys.byPlan('daily'),
        paymentMethodQueryKeys.byPlan('weekly'),
    );
    assert.deepEqual(paymentQueryKeys.list(2, 10), ['payments', 'list', 2, 10]);
});

test('checkout hook opts out of the shared stale time and refreshes on return or reconnect', async t => {
    assert.equal(readCheckoutQueryOptions(null).enabled, false);
    assert.equal(readCheckoutQueryOptions('').enabled, false);

    seedNoSubscription();
    const { checkoutId } = await create(t);
    const options = readCheckoutQueryOptions(checkoutId);
    const controller = new AbortController();

    assert.equal(options.enabled, true);
    assert.equal(options.staleTime, 0);
    assert.equal(options.refetchOnMount, true);
    assert.equal(options.refetchOnWindowFocus, true);
    assert.equal(options.refetchOnReconnect, true);
    assert.equal(options.refetchInterval, false);
    assert.deepEqual(options.queryKey, subscriptionQueryKeys.checkout(checkoutId));
    assert.deepEqual(await respond(t, options.queryFn({ signal: controller.signal })), {
        status: 'PENDING',
    });
    controller.abort();
    await assert.rejects(options.queryFn({ signal: controller.signal }), {
        name: 'AbortError',
    });
});

test('confirmed create rejection records nothing and a fresh attempt can succeed', async t => {
    seedNoSubscription();
    const attemptId = 'rejected-attempt';

    await assert.rejects(
        respond(
            t,
            subscriptionApi.createCheckout({ ...dto, planId: 'missing' }, attemptId),
        ),
        CheckoutCreationRejected,
    );
    assert.deepEqual(await respond(t, subscriptionApi.recoverCheckout(attemptId)), {
        kind: 'absent',
    });
    assert.ok((await create(t)).checkoutId);
});

test('recovery finds the exact checkout even after completion and never creates another', async t => {
    seedNoSubscription();
    assert.deepEqual(await subscriptionApi.recoverCheckout(), { kind: 'unavailable' });
    const { checkoutId } = await respond(
        t,
        subscriptionApi.createCheckout(dto, 'lost-answer'),
    );

    assert.deepEqual(
        await respond(t, subscriptionApi.recoverCheckout('another-attempt')),
        { kind: 'unavailable' },
    );
    assert.deepEqual(await respond(t, subscriptionApi.recoverCheckout('lost-answer')), {
        kind: 'found',
        checkoutId,
    });
    await settle(t);
    assert.deepEqual(await respond(t, subscriptionApi.recoverCheckout('lost-answer')), {
        kind: 'found',
        checkoutId,
    });
    assert.equal(Object.keys(readState().checkouts).length, 1);
});

test('repeated payment session cleanup cancels timers, listeners and writes before same-user re-entry', async t => {
    enterBillingSession('owner');
    seedNoSubscription();
    const events = [];

    subscribeToMockBillingEvents(event => events.push(event));
    const { checkoutId } = await create(t);
    const signal = getCheckoutSessionSignal();
    const oldOperations = Promise.allSettled([
        subscriptionApi.createCheckout(dto, 'stale-write'),
        subscriptionApi.recoverCheckout('stale-recovery', signal),
        subscriptionApi.getCheckoutStatus(checkoutId),
    ]);

    storage.set('unrelated', 'keep');
    clearPaymentSession();
    clearPaymentSession();
    assert.equal(signal.aborted, true);
    enterBillingSession('owner');
    seedNoSubscription();
    const { checkoutId: freshId } = await create(t);

    await settle(t);
    assert.ok(
        (await oldOperations).every(
            result => result.status === 'rejected' && result.reason.name === 'AbortError',
        ),
    );
    assert.deepEqual(events, []);
    assert.deepEqual(Object.keys(readState().checkouts), [freshId]);
    assert.equal(storage.get('unrelated'), 'keep');
});
after(() => hooks.deregister());
