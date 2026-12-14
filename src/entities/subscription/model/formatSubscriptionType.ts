import type { Plan } from './types';

export type SubscriptionType = Plan['subscriptionType'];

const SUBSCRIPTION_TYPE_LABELS: Record<SubscriptionType, string> = {
    DAILY: 'Daily',
    WEEKLY: 'Weekly',
    MONTHLY: 'Monthly',
};

export const formatSubscriptionType = (type?: unknown): string => {
    if (typeof type !== 'string' || !type.trim()) return '—';

    return Object.hasOwn(SUBSCRIPTION_TYPE_LABELS, type)
        ? SUBSCRIPTION_TYPE_LABELS[type as SubscriptionType]
        : type;
};
