export const subscriptionQueryKeys = {
    all: ['subscriptions'] as const,

    // Текущие подписки пользователя (GET /api/v1/billing/subscriptions).
    // Лежит внутри all, поэтому инвалидация subscriptionQueryKeys.all обновит
    // и текущую подписку, и статусы оплаты.
    current: () => [...subscriptionQueryKeys.all, 'current'] as const,

    // Статус конкретной оплаты (GET /api/v1/billing/checkout/{checkoutId}).
    // Используется хуком с polling, поэтому ключ включает checkoutId.
    checkout: (checkoutId: string) =>
        [...subscriptionQueryKeys.all, 'checkout', checkoutId] as const,
};
