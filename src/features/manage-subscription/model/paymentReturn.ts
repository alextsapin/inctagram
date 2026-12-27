import type { PaymentMethod } from '@/entities/subscription';

const providerOrigins: Record<PaymentMethod['provider'], readonly string[]> = {
    stripe: [process.env.NEXT_PUBLIC_STRIPE_CHECKOUT_ORIGIN ?? ''],
    yookassa: [process.env.NEXT_PUBLIC_YOOKASSA_CHECKOUT_ORIGIN ?? ''],
};

export function providerConfigured(provider: PaymentMethod['provider']): boolean {
    const [origin] = providerOrigins[provider];

    return !!origin && !/\*/.test(origin) && validateCheckoutUrl(origin, [origin]);
}

export function validateCheckoutUrl(raw: string, origins: readonly string[]): boolean {
    try {
        const url = new URL(raw);

        return (
            url.protocol === 'https:' &&
            !url.username &&
            !url.password &&
            origins.some(origin => origin === url.origin)
        );
    } catch {
        return false;
    }
}

export function checkoutLink(
    raw: string | null,
    provider: PaymentMethod['provider'],
): string | null {
    return raw &&
        providerConfigured(provider) &&
        validateCheckoutUrl(raw, providerOrigins[provider])
        ? raw
        : null;
}

// OpenAPI defines no callback parameters. Only the stored order can be reconciled.
export function consumePaymentReturn(url: URL, orderId?: string | null): boolean {
    return (
        !!orderId &&
        (url.pathname === '/profile/settings' || url.pathname === '/payments/result')
    );
}
