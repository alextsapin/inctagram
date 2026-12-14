// Категория тарифа в читаемом виде: 'DAILY' → 'Daily'.
// Тип вынесен сюда, чтобы подпись переиспользовали и текущая подписка,
// и история платежей, не дублируя union в нескольких местах.
export type SubscriptionType = 'DAILY' | 'WEEKLY' | 'MONTHLY';

const SUBSCRIPTION_TYPE_LABELS: Record<SubscriptionType, string> = {
    DAILY: 'Daily',
    WEEKLY: 'Weekly',
    MONTHLY: 'Monthly',
};

export const formatSubscriptionType = (type: SubscriptionType): string =>
    SUBSCRIPTION_TYPE_LABELS[type];
