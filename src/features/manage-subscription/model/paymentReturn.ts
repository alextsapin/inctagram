import type { PaymentMethod } from '@/entities/subscription';

const providerOrigins: Record<PaymentMethod['provider'], readonly string[]> = {
    stripe: ['https://checkout.stripe.com'],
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
    orderId?: string | null,
): { href: string; cancelled: boolean; matched: boolean } | null {
    if (
        url.pathname !== '/profile/settings' ||
        (!url.searchParams.has('payment') && !url.searchParams.has('orderId'))
    )
        return null;
    const matched = Boolean(orderId && url.searchParams.get('orderId') === orderId);
    const cancelled = matched && url.searchParams.get('payment') === 'cancel';

    url.searchParams.delete('payment');
    url.searchParams.delete('orderId');

    return { href: url.pathname + url.search + url.hash, cancelled, matched };
}
