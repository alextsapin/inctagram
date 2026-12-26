import { pathToFileURL } from 'node:url';

export const STRIPE_ORIGIN_VAR = 'NEXT_PUBLIC_STRIPE_CHECKOUT_ORIGIN';
export const YOOKASSA_ORIGIN_VAR = 'NEXT_PUBLIC_YOOKASSA_CHECKOUT_ORIGIN';

export const DEFAULT_STRIPE_CHECKOUT_ORIGIN = 'https://checkout.stripe.com';
export const DEFAULT_YOOKASSA_CHECKOUT_ORIGIN = 'https://yoomoney.ru';

const PROVIDERS = [
    {
        name: 'Stripe',
        variable: STRIPE_ORIGIN_VAR,
        fallback: DEFAULT_STRIPE_CHECKOUT_ORIGIN,
    },
    {
        name: 'YooKassa',
        variable: YOOKASSA_ORIGIN_VAR,
        fallback: DEFAULT_YOOKASSA_CHECKOUT_ORIGIN,
    },
];

// Same rules as providerConfigured() in paymentReturn.ts: a non-empty HTTPS
// origin without wildcards, credentials, path, query or hash.
export const validatePaymentOrigin = raw => {
    if (typeof raw !== 'string' || raw.length === 0) {
        return { ok: false, reason: 'value is empty' };
    }

    if (/\s/.test(raw)) {
        return { ok: false, reason: 'value contains whitespace' };
    }

    if (raw.includes('*')) {
        return { ok: false, reason: 'wildcard is not allowed' };
    }

    let url;

    try {
        url = new URL(raw);
    } catch {
        return { ok: false, reason: 'value is not a valid URL' };
    }

    if (url.protocol !== 'https:') {
        return { ok: false, reason: 'HTTPS is required' };
    }

    if (!url.hostname) {
        return { ok: false, reason: 'hostname is missing' };
    }

    if (url.username || url.password) {
        return { ok: false, reason: 'login and password are not allowed' };
    }

    if (url.search) {
        return { ok: false, reason: 'query parameters are not allowed' };
    }

    if (url.hash) {
        return { ok: false, reason: 'hash is not allowed' };
    }

    if (raw !== url.origin) {
        return {
            ok: false,
            reason: 'value must be a canonical origin without a path or trailing slash',
        };
    }

    return { ok: true };
};

export const resolvePaymentOrigin = (env, variable, fallback) => {
    if (
        Object.prototype.hasOwnProperty.call(env, variable) &&
        env[variable] !== undefined
    ) {
        return { value: env[variable], source: 'environment' };
    }

    return { value: fallback, source: 'default' };
};

export const resolvePaymentConfiguration = env =>
    PROVIDERS.map(provider => {
        const resolved = resolvePaymentOrigin(env, provider.variable, provider.fallback);

        return {
            ...provider,
            origin: resolved.value,
            source: resolved.source,
        };
    });

export const formatPaymentDiagnostics = (environmentLabel, providers) => {
    const lines = ['Payment configuration', '', `Environment: ${environmentLabel}`];

    providers.forEach(provider => {
        lines.push(`${provider.name}: enabled`);
        lines.push(`${provider.name} origin: ${provider.origin}`);
        lines.push(`${provider.name} source: ${provider.source}`);
        lines.push('');
    });

    lines.push('Payment configuration validated successfully.');

    return `${lines.join('\n')}\n`;
};

export const validateResolvedConfiguration = providers => {
    const errors = [];

    providers.forEach(provider => {
        const result = validatePaymentOrigin(provider.origin);

        if (!result.ok) {
            errors.push(`${provider.variable} is invalid: ${result.reason}`);
        }
    });

    return errors;
};

const isDirectRun = () => {
    const entry = process.argv[1];

    return Boolean(entry) && import.meta.url === pathToFileURL(entry).href;
};

if (isDirectRun()) {
    const environmentLabel = process.env.PAYMENT_ENVIRONMENT_LABEL || 'CI';
    const providers = resolvePaymentConfiguration(process.env);
    const errors = validateResolvedConfiguration(providers);

    if (errors.length > 0) {
        errors.forEach(message => {
            console.error(`ERROR: ${message}`);
        });
        process.exit(1);
    }

    process.stderr.write(formatPaymentDiagnostics(environmentLabel, providers));
    providers.forEach(provider => {
        process.stdout.write(`${provider.variable}=${provider.origin}\n`);
    });
}
