import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
    canAutoOpenCheckout,
    checkoutTermsDiffer,
    isExpectedYookassaRubleCharge,
    compareCheckoutAmount,
    usdPriceToCents,
} from '../src/features/manage-subscription/model/checkoutTerms.ts';
import {
    consumePaymentReturn,
    validateCheckoutUrl,
} from '../src/features/manage-subscription/model/paymentReturn.ts';
import {
    purchaseAllowed,
    sameBusinessUntil,
} from '../src/features/manage-subscription/model/purchaseEligibility.ts';
import {
    accountSettingsHref,
    paymentCancelReturnHref,
} from '../src/shared/config/navigation/index.ts';
import {
    formatBillingAmount,
    formatCurrency,
    formatPurchaseAmount,
} from '../src/shared/lib/formatCurrency.ts';

test('payment prices use the local currency format without converting the amount', () => {
    ['USD', 'RUB', 'EUR', 'JPY', 'KWD'].forEach(currency => {
        const format = new Intl.NumberFormat(undefined, { style: 'currency', currency });

        [0, 1234.56].forEach(amount => {
            assert.equal(formatCurrency(amount, currency), format.format(amount));
        });
    });
    assert.equal(formatCurrency(10, ' usd '), formatCurrency(10, 'USD'));
});

test('invalid currencies keep the amount and invalid amounts show a dash', () => {
    ['', ' ', 'INVALID', 'ZZZ', '12$', null, undefined].forEach(currency => {
        assert.equal(formatCurrency(1234.56, currency), (1234.56).toLocaleString());
        assert.equal(formatCurrency(0, currency), (0).toLocaleString());
    });
    [NaN, Infinity, -Infinity, null, undefined, '10'].forEach(amount => {
        assert.equal(formatCurrency(amount, 'USD'), '—');
        assert.equal(formatCurrency(amount, ''), '—');
    });
});

const allowed = ['https://checkout.example'];

[
    ['https://checkout.example/pay?id=123', true],
    ['http://checkout.example/pay', false],
    ['https://checkout.example.bad.test/', false],
    ['https://bad.test/checkout.example', false],
    ['https://user:pw@checkout.example/', false],
    ['https://checkout.example:8080/', false],
    ['/mock-checkout/1', false],
    ['data:text/plain,not-a-checkout', false],
].forEach(([url, expected]) =>
    test(`redirect validation: ${url}`, () =>
        assert.equal(validateCheckoutUrl(url, allowed), expected)),
);

test('subscription expiration timestamps compare by instant, not string form', () => {
    assert.equal(
        sameBusinessUntil('2027-01-25T10:00:00Z', '2027-01-25T10:00:00.000Z'),
        true,
    );
    assert.equal(
        sameBusinessUntil('2027-01-25T10:00:00Z', '2027-01-25T12:00:00+02:00'),
        true,
    );
    assert.equal(
        sameBusinessUntil('2027-01-25T10:00:00Z', '2027-01-25T11:00:00Z'),
        false,
    );
    assert.equal(sameBusinessUntil('not-a-date', 'also-bad'), false);
    assert.equal(sameBusinessUntil(null, null), true);
    assert.equal(sameBusinessUntil(null, '2027-01-25T10:00:00Z'), false);
    assert.equal(sameBusinessUntil(undefined, undefined), false);
});

test('purchase eligibility requires matching expired businessUntil values', () => {
    const user = {
        accountType: 'personal',
        businessUntil: '2020-01-01T00:00:00.000Z',
    };
    const state = {
        autoRenew: false,
        businessUntil: '2020-01-01T00:00:00Z',
    };

    assert.equal(purchaseAllowed(user, state), true);
    assert.equal(
        purchaseAllowed(user, { ...state, businessUntil: '2020-01-02T00:00:00Z' }),
        false,
    );
    assert.equal(purchaseAllowed(user, { ...state, autoRenew: true }), false);
});

test('historical purchase amounts convert only confirmed billing currencies', () => {
    assert.equal(formatPurchaseAmount(1000, 'USD'), formatBillingAmount(1000, 'USD'));
    assert.equal(formatPurchaseAmount(1000, 'RUB'), formatBillingAmount(1000, 'RUB'));
    assert.equal(formatPurchaseAmount(42, 'EUR'), formatCurrency(42, 'EUR'));
    assert.equal(formatPurchaseAmount(Number.NaN, 'USD'), '—');
    assert.equal(formatPurchaseAmount(null, 'USD'), '—');
    assert.equal(formatPurchaseAmount(42, ''), '—');
});

test('checkout amount comparison uses integer cents and rejects currency conversion', () => {
    assert.equal(usdPriceToCents(50), 5000);
    assert.equal(usdPriceToCents(19.99), 1999);
    assert.equal(usdPriceToCents(10.5), 1050);
    assert.equal(usdPriceToCents(Number.NaN), null);
    assert.equal(usdPriceToCents(-1), null);
    assert.equal(compareCheckoutAmount(50, 5000, 'USD'), 'match');
    assert.equal(compareCheckoutAmount(50, 12500, 'USD'), 'mismatch');
    assert.equal(compareCheckoutAmount(50, 5000, 'RUB'), 'currency');
    assert.equal(compareCheckoutAmount(undefined, 5000, 'USD'), 'unknown');
    assert.equal(compareCheckoutAmount(Number.NaN, 5000, 'USD'), 'unknown');
    assert.equal(compareCheckoutAmount(50, 10.5, 'USD'), 'unknown');
    assert.equal(
        checkoutTermsDiffer(
            { autoRenew: true, confirmedPrice: 50 },
            { amount: 5000, currency: 'USD', autoRenew: true },
        ),
        false,
    );
    assert.equal(
        checkoutTermsDiffer(
            { autoRenew: true, confirmedPrice: 50 },
            { amount: 12500, currency: 'USD', autoRenew: true },
        ),
        true,
    );
    assert.equal(
        checkoutTermsDiffer(
            { autoRenew: false, confirmedPrice: 50 },
            { amount: 5000, currency: 'USD', autoRenew: true },
        ),
        true,
    );
    assert.equal(
        checkoutTermsDiffer(
            { autoRenew: true },
            { amount: 5000, currency: 'USD', autoRenew: true },
        ),
        false,
    );
    assert.equal(
        canAutoOpenCheckout(
            { autoRenew: true, confirmedPrice: 50 },
            { amount: 5000, currency: 'USD', autoRenew: true },
        ),
        true,
    );
    assert.equal(
        canAutoOpenCheckout(
            { autoRenew: true, confirmedPrice: 50 },
            { amount: 12500, currency: 'USD', autoRenew: true },
        ),
        false,
    );
    assert.equal(
        canAutoOpenCheckout(
            { autoRenew: false, confirmedPrice: 50 },
            { amount: 5000, currency: 'USD', autoRenew: true },
        ),
        false,
    );
    assert.equal(
        canAutoOpenCheckout(
            { autoRenew: true },
            { amount: 5000, currency: 'USD', autoRenew: true },
        ),
        false,
    );
    assert.equal(
        isExpectedYookassaRubleCharge(
            { provider: 'yookassa', autoRenew: true },
            { provider: 'yookassa', currency: 'RUB', autoRenew: true },
        ),
        true,
    );
    assert.equal(
        isExpectedYookassaRubleCharge(
            { provider: 'yookassa', autoRenew: true },
            { provider: 'yookassa', currency: 'RUB', autoRenew: false },
        ),
        false,
    );
    assert.equal(
        isExpectedYookassaRubleCharge(
            { provider: 'stripe', autoRenew: true },
            { provider: 'stripe', currency: 'RUB', autoRenew: true },
        ),
        false,
    );
    assert.equal(
        isExpectedYookassaRubleCharge(
            { provider: 'yookassa', autoRenew: true },
            { provider: 'yookassa', currency: 'USD', autoRenew: true },
        ),
        false,
    );
    assert.equal(
        canAutoOpenCheckout(
            { autoRenew: true, confirmedPrice: 19.99 },
            { amount: 1999, currency: 'USD', autoRenew: true },
        ),
        true,
    );
});

test('minor units from checkout and history are converted exactly once', () => {
    assert.equal(formatBillingAmount(1000, 'USD'), formatCurrency(10, 'USD'));
    assert.equal(formatBillingAmount(100000, 'RUB'), formatCurrency(1000, 'RUB'));
});
test('unconfirmed callback parameters cannot identify an order or modify the query', () => {
    const url = new URL(
        'https://app.test/profile/settings?part=account&payment=success&orderId=other&lang=en#account',
    );
    const before = url.href;

    assert.equal(consumePaymentReturn(url, null), false);
    assert.equal(consumePaymentReturn(url, 'stored'), true);
    assert.equal(url.href, before);
});
test('universal return only reconciles a stored order, regardless of provider claims', () => {
    const url = new URL(
        'https://app.test/payments/result?status=succeeded&orderId=other&session_id=bad',
    );
    const before = url.href;

    assert.equal(consumePaymentReturn(url), false);
    assert.equal(consumePaymentReturn(url, 'stored'), true);
    assert.equal(url.href, before);
    assert.equal(consumePaymentReturn(new URL('/', url), 'stored'), false);
});
test('payment success return path cannot confirm a payment by itself', () => {
    const url = new URL(
        'https://app.test/payments/success?session_id=cs_test&orderId=forged&payment=success',
    );
    const before = url.href;

    assert.equal(consumePaymentReturn(url, null), false);
    assert.equal(consumePaymentReturn(url, 'stored'), false);
    assert.equal(url.href, before);
});
test('own profile query parameters cannot confirm a payment', () => {
    const url = new URL(
        'https://app.test/profile/billing?session_id=cs_test&orderId=forged&payment=success',
    );
    const before = url.href;

    assert.equal(consumePaymentReturn(url, null), false);
    assert.equal(consumePaymentReturn(url, 'stored'), false);
    assert.equal(url.href, before);
});
test('a cancel query cannot confirm cancellation', () => {
    const url = new URL('https://app.test/profile/settings?payment=cancel');

    assert.equal(consumePaymentReturn(url, null), false);
    assert.equal(validateCheckoutUrl('https://checkout.example/', []), false);
});
test('payment cancel return path cannot confirm cancellation by itself', () => {
    const url = new URL(
        'https://app.test/payments/cancel?session_id=cs_test&orderId=forged&payment=cancel',
    );
    const before = url.href;

    assert.equal(consumePaymentReturn(url, 'stored'), false);
    assert.equal(url.href, before);
    assert.equal(accountSettingsHref, '/profile/settings?part=account');
    assert.equal(paymentCancelReturnHref, `${accountSettingsHref}&paymentReturn=cancel`);
});
test('payment handoff marker is bound to the user and order and does not confirm payment', async t => {
    const records = new Map();

    Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        value: {
            getItem: key => records.get(key) ?? null,
            setItem: (key, value) => records.set(key, String(value)),
            removeItem: key => records.delete(key),
            key: index => [...records.keys()][index] ?? null,
            get length() {
                return records.size;
            },
        },
    });
    t.after(() => Reflect.deleteProperty(globalThis, 'localStorage'));
    const {
        markPaymentHandoff,
        hasPaymentHandoff,
        clearPaymentHandoff,
        clearPaymentHandoffs,
        paymentHandoffKey,
        PAYMENT_CONFIRMATION_HINT_MS,
    } = await import(
        new URL(
            '../src/features/manage-subscription/model/paymentHandoff.ts?handoff',
            import.meta.url,
        )
    );
    const orderId = crypto.randomUUID();
    const requestId = crypto.randomUUID();

    assert.equal(PAYMENT_CONFIRMATION_HINT_MS, 30_000);
    assert.equal(hasPaymentHandoff('u1', orderId, requestId), false);
    assert.equal(markPaymentHandoff('u1', orderId, requestId), true);
    assert.equal(hasPaymentHandoff('u1', orderId, requestId), true);
    assert.equal(hasPaymentHandoff('u2', orderId, requestId), false);
    assert.equal(hasPaymentHandoff('u1', crypto.randomUUID(), requestId), false);
    assert.equal(markPaymentHandoff('', orderId, requestId), false);
    assert.equal(markPaymentHandoff('u1', 'not-an-order', requestId), false);
    assert.equal(
        consumePaymentReturn(new URL('https://app.test/profile/u1'), orderId),
        false,
    );
    clearPaymentHandoff('u1');
    assert.equal(hasPaymentHandoff('u1', orderId, requestId), false);
    assert.equal(markPaymentHandoff('u1', orderId, requestId), true);
    assert.equal(markPaymentHandoff('u2', orderId, crypto.randomUUID()), true);
    clearPaymentHandoffs();
    assert.equal(records.get(paymentHandoffKey('u1')), undefined);
    assert.equal(records.get(paymentHandoffKey('u2')), undefined);
});
const storageKey = 'inctagram:payment:v4:u1';
const attempt = {
    userId: 'u1',
    planId: 2,
    requestId: crypto.randomUUID(),
    paymentMethodId: 1,
    orderId: crypto.randomUUID(),
    provider: 'stripe',
    autoRenew: false,
};
const storageModule = new URL(
    '../src/entities/subscription/model/checkoutContext.ts',
    import.meta.url,
);

test('v2 and v3 migration sanitizes data, keeps other users isolated and survives logout', async t => {
    const records = new Map([['other', 'keep']]);

    Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        value: {
            getItem: key => records.get(key) ?? null,
            setItem: (key, value) => records.set(key, value),
            removeItem: key => records.delete(key),
        },
    });
    t.after(() => Reflect.deleteProperty(globalThis, 'localStorage'));
    records.set(storageKey, '{invalid');
    const first = await import(new URL(`${storageModule.href}?bad`));

    assert.equal(first.readCheckoutContext('u1'), null);
    records.set(
        'inctagram:payment:v2',
        JSON.stringify({ ...attempt, provider: undefined, autoRenew: undefined }),
    );
    assert.deepEqual(first.readCheckoutContext('u1'), attempt);
    assert.deepEqual(first.readCheckoutContext('u1', true), attempt);
    first.saveCheckoutContext(attempt);
    const reloaded = await import(new URL(`${storageModule.href}?reloaded`));

    assert.deepEqual(reloaded.readCheckoutContext('u1'), attempt);
    reloaded.saveCheckoutContext({ ...attempt, confirmedPrice: 50 });
    assert.equal(reloaded.readCheckoutContext('u1')?.confirmedPrice, 50);
    reloaded.saveCheckoutContext(attempt);
    assert.equal(reloaded.readCheckoutContext('u1')?.confirmedPrice, undefined);
    assert.equal(reloaded.readCheckoutContext('u2'), null);
    const legacy = {
        ...attempt,
        userId: 'u2',
        requestId: crypto.randomUUID(),
        accessToken: 'x',
        refreshToken: 'y',
        checkoutUrl: 'https://example.test',
        profile: {},
        receiptLink: 'x',
    };

    records.set('inctagram:payment:v3', JSON.stringify(legacy));
    reloaded.clearPaymentSession();
    assert.deepEqual(reloaded.readCheckoutContext('u1'), attempt);
    assert.ok(records.has('inctagram:payment:v3'));
    const other = { ...attempt, userId: 'u2', requestId: legacy.requestId };

    assert.deepEqual(reloaded.readCheckoutContext('u2'), other);
    assert.ok(records.has('inctagram:payment:v3'));
    assert.deepEqual(reloaded.readCheckoutContext('u2', true), other);
    assert.equal(records.has('inctagram:payment:v3'), false);
    assert.deepEqual(
        JSON.parse(records.get(reloaded.checkoutKey('u2'))),
        JSON.parse(JSON.stringify({ ...other, userId: undefined })),
    );
    reloaded.removeCheckoutContext('u2');
    assert.deepEqual(reloaded.readCheckoutContext('u1'), attempt);
    [
        { orderId: 'mock-order' },
        { provider: 'unknown' },
        { planId: -1 },
        { paymentMethodId: 0 },
        { autoRenew: 'yes' },
        { requestId: 'bad' },
        { conflict: 'yes' },
        { userId: 'other' },
    ].forEach(change => {
        records.set(storageKey, JSON.stringify({ ...attempt, ...change }));
        assert.equal(reloaded.readCheckoutContext('u1'), null);
    });
    const renewed = { ...attempt, autoRenew: true, orderId: null };

    records.set(storageKey, JSON.stringify(renewed));
    assert.deepEqual(reloaded.readCheckoutContext('u1'), renewed);
    const lost = { ...attempt, orderId: null, conflict: true };

    reloaded.saveCheckoutContext(lost);
    reloaded.clearPaymentSession();
    assert.deepEqual(reloaded.readCheckoutContext('u1'), lost);
    reloaded.removeCheckoutContext('u1');
    assert.deepEqual([...records], [['other', 'keep']]);
});
test('blocked storage prevents starting an unrecoverable payment', async t => {
    Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        get() {
            throw Error('blocked');
        },
    });
    t.after(() => Reflect.deleteProperty(globalThis, 'localStorage'));
    const module = await import(new URL(`${storageModule.href}?blocked`));

    assert.equal(module.readCheckoutContext('u1'), null);
    assert.equal(module.saveCheckoutContext(attempt), false);
    assert.equal(module.readCheckoutContext('u1'), null);
    module.removeCheckoutContext('u1');
    assert.equal(module.readCheckoutContext('u1'), null);
});

test('a resolved old Promise cannot write through the new same-user checkout session signal', async t => {
    const records = new Map();

    Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        value: {
            getItem: k => records.get(k),
            setItem: (k, v) => records.set(k, v),
            removeItem: k => records.delete(k),
        },
    });
    t.after(() => Reflect.deleteProperty(globalThis, 'localStorage'));
    const module = await import(new URL(`${storageModule.href}?generation`));
    const signal = module.getCheckoutSessionSignal();
    const late = Promise.resolve().then(() => {
        if (!signal.aborted) module.saveCheckoutContext(attempt);
    });

    module.clearPaymentSession();
    module.clearPaymentSession();
    const newAttempt = { ...attempt, orderId: null, requestId: crypto.randomUUID() };

    module.saveCheckoutContext(newAttempt);
    await late;
    assert.equal(signal.aborted, true);
    assert.equal(module.getCheckoutSessionSignal().aborted, false);
    assert.deepEqual(module.readCheckoutContext('u1'), newAttempt);
    module.clearPaymentSession();
});

test('invalid build settings never enable the provider or authorize its URLs', async t => {
    const names = [
        'NEXT_PUBLIC_STRIPE_CHECKOUT_ORIGIN',
        'NEXT_PUBLIC_YOOKASSA_CHECKOUT_ORIGIN',
    ];
    const previous = names.map(name => process.env[name]);

    t.after(() =>
        names.forEach((name, index) => {
            if (previous[index] === undefined) Reflect.deleteProperty(process.env, name);
            else process.env[name] = previous[index];
        }),
    );
    const probe = async (stripe, yoo) => {
        process.env[names[0]] = stripe;
        process.env[names[1]] = yoo;
        const { providerConfigured, checkoutLink } = await import(
            new URL(
                `../src/features/manage-subscription/model/paymentReturn.ts?${encodeURIComponent(
                    stripe,
                )}`,
                import.meta.url,
            )
        );

        assert.equal(providerConfigured('stripe'), false);
        assert.equal(providerConfigured('yookassa'), false);
        assert.equal(checkoutLink(`${stripe}/pay`, 'stripe'), null);
    };

    await probe('https://*.example', 'http://checkout.example');
    await probe('https://user:pass@checkout.example', 'https://checkout.example/path');
    await probe('https://checkout.example/', 'https://checkout.example?bad');
});
