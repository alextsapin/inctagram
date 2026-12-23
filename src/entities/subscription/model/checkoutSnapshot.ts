import {
    checkoutStatuses,
    type SubscriptionCheckoutDto,
    type CheckoutStatus,
} from '../api/dto';

import { isOrderId, type CheckoutContext } from './checkoutContext';

export const isTerminal = (status?: CheckoutStatus | null): boolean =>
    status === 'succeeded' || status === 'failed' || status === 'canceled';

export function parseCheckout(
    value: unknown,
    expected: Pick<CheckoutContext, 'orderId' | 'provider' | 'autoRenew'>,
): SubscriptionCheckoutDto | null {
    if (!value || typeof value !== 'object') return null;
    const row: Partial<SubscriptionCheckoutDto> = value;

    if (
        !isOrderId(row.orderId) ||
        (expected.orderId !== null && row.orderId !== expected.orderId) ||
        row.provider !== expected.provider ||
        row.autoRenew !== expected.autoRenew ||
        (row.currency !== 'USD' && row.currency !== 'RUB') ||
        typeof row.amount !== 'number' ||
        !Number.isSafeInteger(row.amount) ||
        row.amount < 0 ||
        !(row.paymentId === null || typeof row.paymentId === 'string') ||
        !(row.checkoutUrl === null || typeof row.checkoutUrl === 'string') ||
        !row.status ||
        !checkoutStatuses.includes(row.status)
    )
        return null;

    return {
        orderId: row.orderId,
        provider: row.provider,
        autoRenew: row.autoRenew,
        currency: row.currency,
        amount: row.amount,
        paymentId: row.paymentId,
        status: row.status,
        checkoutUrl: row.checkoutUrl,
    };
}
