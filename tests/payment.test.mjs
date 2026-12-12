import assert from 'node:assert/strict';
import { test } from 'node:test';

import { observeCheckout } from '../src/features/manage-subscription/model/billingEvents.ts';
import {
    consumePaymentReturn,
    validateCheckoutUrl,
} from '../src/features/manage-subscription/model/paymentReturn.ts';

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

test('a matching return removes only payment parameters and preserves the fragment', () => {
    const url = new URL(
        'https://app.test/profile/settings?part=account&payment=success&checkoutId=a&lang=en#account',
    );

    assert.deepEqual(consumePaymentReturn(url, 'a'), {
        href: '/profile/settings?part=account&lang=en#account',
        matched: true,
        cancelled: false,
    });
    assert.equal(consumePaymentReturn(url, 'a'), null);
});
test('foreign and cancelled returns carry no payment verdict', () => {
    const url = 'https://app.test/profile/settings?payment=cancel&checkoutId=a';

    assert.equal(consumePaymentReturn(new URL(url), 'b').matched, false);
    assert.equal(consumePaymentReturn(new URL(url), 'a').cancelled, true);
    assert.equal(validateCheckoutUrl('https://checkout.example/', []), false);
});

const storageKey = 'inctagram:payment:checkout';
const attempt = {
    userId: 'u1',
    planId: 'weekly',
    paymentMethodId: 'card',
    checkoutId: 'c1',
};
const storageModule = new URL(
    '../src/entities/subscription/model/checkoutContext.ts',
    import.meta.url,
);

test('corrupt or foreign saved checkout is discarded without touching unrelated storage', async t => {
    const records = new Map([['other', 'keep']]);

    Object.defineProperty(globalThis, 'sessionStorage', {
        configurable: true,
        value: {
            getItem: key => records.get(key) ?? null,
            setItem: (key, value) => records.set(key, value),
            removeItem: key => records.delete(key),
        },
    });
    t.after(() => Reflect.deleteProperty(globalThis, 'sessionStorage'));
    records.set(storageKey, '{invalid');
    const first = await import(new URL(`${storageModule.href}?bad`));

    assert.equal(first.readCheckoutContext('u1'), null);
    first.saveCheckoutContext(attempt);
    const reloaded = await import(new URL(`${storageModule.href}?reloaded`));

    assert.deepEqual(reloaded.readCheckoutContext('u1'), attempt);
    assert.equal(reloaded.readCheckoutContext('u2'), null);
    assert.deepEqual([...records], [['other', 'keep']]);
});
test('blocked storage retains current checkout in memory until logout', async t => {
    Object.defineProperty(globalThis, 'sessionStorage', {
        configurable: true,
        get() {
            throw Error('blocked');
        },
    });
    t.after(() => Reflect.deleteProperty(globalThis, 'sessionStorage'));
    const module = await import(new URL(`${storageModule.href}?blocked`));

    assert.equal(module.readCheckoutContext('u1'), null);
    module.saveCheckoutContext(attempt);
    assert.deepEqual(module.readCheckoutContext('u1'), attempt);
    module.saveCheckoutContext(null);
    assert.equal(module.readCheckoutContext('u1'), null);
});

test('event source subscribes before reading, filters events, reconciles reconnect and releases listeners', () => {
    const reads = [];
    let emit;
    let connected;
    let closed = false;
    const source = (listener, onReconnect) => {
        emit = listener;
        connected = onReconnect;
        reads.push('subscribed');
        listener({ type: 'payment.status.changed', checkoutId: 'a', status: 'PAID' });

        return () => {
            closed = true;
        };
    };
    const stop = observeCheckout('a', source, () => reads.push('read'));

    assert.deepEqual(reads, ['subscribed', 'read', 'read']);
    emit({ type: 'unknown', checkoutId: 'a', status: 'PAID' });
    emit({ type: 'payment.status.changed', checkoutId: 'other', status: 'PAID' });
    emit({ type: 'payment.status.changed', checkoutId: 'a', status: 'UNKNOWN' });
    assert.equal(reads.length, 3);
    connected();
    assert.equal(reads.length, 4);
    stop();
    connected();
    emit({ type: 'payment.status.changed', checkoutId: 'a', status: 'PENDING' });
    assert.equal(closed, true);
    assert.equal(reads.length, 4);
});

test('a resolved old Promise cannot write through the new same-user checkout session signal', async () => {
    const module = await import(new URL(`${storageModule.href}?generation`));
    const signal = module.getCheckoutSessionSignal();
    const late = Promise.resolve().then(() => {
        if (!signal.aborted) module.saveCheckoutContext(attempt);
    });

    module.clearCheckoutContext();
    module.clearCheckoutContext();
    const newAttempt = { ...attempt, checkoutId: null, attemptId: 'new-session' };

    module.saveCheckoutContext(newAttempt);
    await late;
    assert.equal(signal.aborted, true);
    assert.equal(module.getCheckoutSessionSignal().aborted, false);
    assert.equal(module.readCheckoutContext('u1'), newAttempt);
});
