import type { CheckoutContext, SubscriptionCheckoutDto } from '@/entities/subscription';

const MINOR_UNITS = 100;
const CENT_EPSILON = 1e-6;

export type AmountCheck = 'match' | 'mismatch' | 'currency' | 'unknown';

/** Convert a USD catalog price to integer cents without float equality checks. */
export function usdPriceToCents(price: number): number | null {
    if (!Number.isFinite(price) || price < 0) return null;
    const scaled = price * MINOR_UNITS;
    const cents = Math.round(scaled);

    if (!Number.isSafeInteger(cents) || Math.abs(scaled - cents) > CENT_EPSILON)
        return null;

    return cents;
}

export function compareCheckoutAmount(
    confirmedPrice: number | undefined,
    amount: number,
    currency: string,
): AmountCheck {
    if (confirmedPrice === undefined) return 'unknown';
    const cents = usdPriceToCents(confirmedPrice);

    if (cents === null || !Number.isSafeInteger(amount) || amount < 0) return 'unknown';
    if (currency !== 'USD') return 'currency';

    return cents === amount ? 'match' : 'mismatch';
}

export function checkoutTermsKey(
    orderId: string,
    snapshot: Pick<SubscriptionCheckoutDto, 'amount' | 'currency' | 'autoRenew'>,
): string {
    return `${orderId}:${snapshot.amount}:${snapshot.currency}:${snapshot.autoRenew}`;
}

export function checkoutTermsDiffer(
    attempt: Pick<CheckoutContext, 'autoRenew' | 'confirmedPrice'>,
    snapshot: Pick<SubscriptionCheckoutDto, 'amount' | 'currency' | 'autoRenew'>,
): boolean {
    if (snapshot.autoRenew !== attempt.autoRenew) return true;
    const amount = compareCheckoutAmount(
        attempt.confirmedPrice,
        snapshot.amount,
        snapshot.currency,
    );

    return amount === 'mismatch' || amount === 'currency';
}

export function isExpectedYookassaRubleCharge(
    attempt: Pick<CheckoutContext, 'provider' | 'autoRenew'>,
    snapshot: Pick<SubscriptionCheckoutDto, 'provider' | 'currency' | 'autoRenew'>,
): boolean {
    return (
        attempt.provider === 'yookassa' &&
        snapshot.provider === 'yookassa' &&
        snapshot.currency === 'RUB' &&
        snapshot.autoRenew === attempt.autoRenew
    );
}

export function canAutoOpenCheckout(
    attempt: Pick<CheckoutContext, 'autoRenew' | 'confirmedPrice'>,
    snapshot: Pick<SubscriptionCheckoutDto, 'amount' | 'currency' | 'autoRenew'>,
): boolean {
    return (
        snapshot.autoRenew === attempt.autoRenew &&
        compareCheckoutAmount(
            attempt.confirmedPrice,
            snapshot.amount,
            snapshot.currency,
        ) === 'match'
    );
}
