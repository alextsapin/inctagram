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
        typeof row.autoRenew !== 'boolean' ||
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

export function sameSnapshot(
    a: SubscriptionCheckoutDto | undefined,
    b: SubscriptionCheckoutDto | null,
): boolean {
    return (
        !!a &&
        !!b &&
        a.orderId === b.orderId &&
        a.provider === b.provider &&
        a.status === b.status &&
        a.checkoutUrl === b.checkoutUrl &&
        a.paymentId === b.paymentId &&
        a.amount === b.amount &&
        a.currency === b.currency &&
        a.autoRenew === b.autoRenew
    );
}

// Only a dedicated GET can resolve ambiguous link changes. A queued frame cannot
// revoke a pending payment, and reconciliation has no fixed rank among states.
export type SnapshotSource = 'event' | 'read' | 'verification' | 'late';
export function checkoutDecision(
    current: SubscriptionCheckoutDto | null,
    next: SubscriptionCheckoutDto,
    source: SnapshotSource,
    linkWithdrawn = false,
): 'accept' | 'ignore' | 'verify' {
    if (!current) return 'accept';
    if (
        isTerminal(current.status) ||
        current.orderId !== next.orderId ||
        current.provider !== next.provider
    )
        return 'ignore';
    if (isTerminal(next.status)) return 'accept';
    if (sameSnapshot(current, next)) return 'ignore';
    if (next.status === 'queued' && current.status !== 'queued') return 'ignore';
    if (source === 'late') return 'verify';
    if (next.status === 'reconciliation_required') return 'accept';
    if (
        source !== 'verification' &&
        (current.autoRenew !== next.autoRenew ||
            current.amount !== next.amount ||
            current.currency !== next.currency)
    )
        return 'verify';
    if (linkWithdrawn && next.checkoutUrl && source !== 'verification') return 'verify';
    if (
        source !== 'verification' &&
        ((current.checkoutUrl && current.checkoutUrl !== next.checkoutUrl) ||
            (current.paymentId && !next.paymentId) ||
            (current.status === 'reconciliation_required' && source === 'event'))
    )
        return 'verify';

    return 'accept';
}
