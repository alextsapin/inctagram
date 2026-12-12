import type { PaymentMethod } from '@/entities/subscription';

// Empty until the backend confirms provider-specific checkout origins.
const providerOrigins: Record<PaymentMethod['provider'], readonly string[]> = {
    STRIPE: [],
    YOOKASSA: [],
};

export function validateCheckoutUrl(raw: string, origins: readonly string[]): boolean {
    try {
        const url = new URL(raw);

        return (
            url.protocol === 'https:' &&
            !url.username &&
            !url.password &&
            origins.includes(url.origin)
        );
    } catch {
        return false;
    }
}

export function redirectToCheckout(
    raw: string,
    provider: PaymentMethod['provider'],
): boolean {
    if (!validateCheckoutUrl(raw, providerOrigins[provider])) return false;
    window.location.assign(raw);

    return true;
}

export function consumePaymentReturn(
    url: URL,
    checkoutId?: string | null,
): { href: string; cancelled: boolean; matched: boolean } | null {
    if (
        url.pathname !== '/profile/settings' ||
        (!url.searchParams.has('payment') && !url.searchParams.has('checkoutId'))
    )
        return null;
    const matched = Boolean(
        checkoutId && url.searchParams.get('checkoutId') === checkoutId,
    );
    const cancelled = matched && url.searchParams.get('payment') === 'cancel';

    url.searchParams.delete('payment');
    url.searchParams.delete('checkoutId');

    return { href: url.pathname + url.search + url.hash, cancelled, matched };
}
