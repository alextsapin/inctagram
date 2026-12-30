import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
    DEFAULT_STRIPE_CHECKOUT_ORIGIN,
    DEFAULT_YOOKASSA_CHECKOUT_ORIGIN,
    STRIPE_ORIGIN_VAR,
    YOOKASSA_ORIGIN_VAR,
    formatPaymentDiagnostics,
    resolvePaymentConfiguration,
    validatePaymentOrigin,
    validateResolvedConfiguration,
} from '../scripts/validate-payment-origins.mjs';

const scriptPath = fileURLToPath(
    new URL('../scripts/validate-payment-origins.mjs', import.meta.url),
);

const validOrigins = [DEFAULT_STRIPE_CHECKOUT_ORIGIN, DEFAULT_YOOKASSA_CHECKOUT_ORIGIN];

const invalidOrigins = [
    'http://checkout.stripe.com',
    'https://checkout.stripe.com/',
    'https://checkout.stripe.com/payment',
    'https://*.stripe.com',
    'https://yoomoney.ru?test=true',
    'https://user:password@example.com',
    'not-a-url',
    '',
    ' https://checkout.stripe.com',
    'https://checkout.stripe.com#pay',
];

const runValidator = overrides => {
    const env = { ...process.env, PAYMENT_ENVIRONMENT_LABEL: 'Development' };

    delete env[STRIPE_ORIGIN_VAR];
    delete env[YOOKASSA_ORIGIN_VAR];
    Object.assign(env, overrides);

    return spawnSync(process.execPath, [scriptPath], {
        encoding: 'utf8',
        env,
    });
};

test('canonical HTTPS origins used by Stripe and YooKassa are accepted', () => {
    validOrigins.forEach(origin => {
        assert.deepEqual(validatePaymentOrigin(origin), { ok: true });
    });
});

test('invalid payment origins from the CI contract are rejected', () => {
    invalidOrigins.forEach(origin => {
        assert.equal(validatePaymentOrigin(origin).ok, false);
    });
});

test('missing Jenkins variables fall back to the shared default origins', () => {
    const resolved = resolvePaymentConfiguration({});

    assert.deepEqual(
        resolved.map(provider => [provider.origin, provider.source]),
        [
            [DEFAULT_STRIPE_CHECKOUT_ORIGIN, 'default'],
            [DEFAULT_YOOKASSA_CHECKOUT_ORIGIN, 'default'],
        ],
    );
    assert.deepEqual(validateResolvedConfiguration(resolved), []);
});

test('a Jenkins override replaces only the matching provider origin', () => {
    const stripeOnly = resolvePaymentConfiguration({
        [STRIPE_ORIGIN_VAR]: 'https://checkout.stripe.example',
    });
    const yooOnly = resolvePaymentConfiguration({
        [YOOKASSA_ORIGIN_VAR]: 'https://pay.yoomoney.example',
    });
    const both = resolvePaymentConfiguration({
        [STRIPE_ORIGIN_VAR]: 'https://checkout.stripe.example',
        [YOOKASSA_ORIGIN_VAR]: 'https://pay.yoomoney.example',
    });

    assert.equal(stripeOnly[0].origin, 'https://checkout.stripe.example');
    assert.equal(stripeOnly[0].source, 'environment');
    assert.equal(stripeOnly[1].origin, DEFAULT_YOOKASSA_CHECKOUT_ORIGIN);
    assert.equal(stripeOnly[1].source, 'default');

    assert.equal(yooOnly[0].origin, DEFAULT_STRIPE_CHECKOUT_ORIGIN);
    assert.equal(yooOnly[0].source, 'default');
    assert.equal(yooOnly[1].origin, 'https://pay.yoomoney.example');
    assert.equal(yooOnly[1].source, 'environment');

    assert.equal(both[0].source, 'environment');
    assert.equal(both[1].source, 'environment');
});

test('diagnostics name the environment and origin sources without extra secrets', () => {
    const output = formatPaymentDiagnostics(
        'Production',
        resolvePaymentConfiguration({
            [STRIPE_ORIGIN_VAR]: 'https://checkout.stripe.example',
        }),
    );

    assert.match(output, /Environment: Production/);
    assert.match(output, /Stripe origin: https:\/\/checkout\.stripe\.example/);
    assert.match(output, /Stripe source: environment/);
    assert.match(output, /YooKassa origin: https:\/\/yoomoney\.ru/);
    assert.match(output, /YooKassa source: default/);
    assert.match(output, /Payment configuration validated successfully/);
    assert.doesNotMatch(output, /\.env\.local/);
});

test('the validator CLI uses defaults, reports sources and hides invalid values', () => {
    const defaults = runValidator({});

    assert.equal(defaults.status, 0);
    assert.match(defaults.stderr, /Environment: Development/);
    assert.match(defaults.stderr, /Stripe source: default/);
    assert.match(defaults.stderr, /YooKassa source: default/);
    assert.equal(
        defaults.stdout,
        `${STRIPE_ORIGIN_VAR}=${DEFAULT_STRIPE_CHECKOUT_ORIGIN}\n${YOOKASSA_ORIGIN_VAR}=${DEFAULT_YOOKASSA_CHECKOUT_ORIGIN}\n`,
    );

    const invalid = runValidator({
        [STRIPE_ORIGIN_VAR]: 'https://user:password@example.com',
    });

    assert.equal(invalid.status, 1);
    assert.match(invalid.stderr, new RegExp(`${STRIPE_ORIGIN_VAR} is invalid`));
    assert.doesNotMatch(invalid.stderr, /user:password/);
    assert.doesNotMatch(invalid.stdout, /user:password/);
});
