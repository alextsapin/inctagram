export type SubscriptionType = 'DAILY' | 'WEEKLY' | 'MONTHLY';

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
