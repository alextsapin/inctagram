export const subscriptionQueryKeys = {
    all: ['subscriptions'] as const,
    current: () => [...subscriptionQueryKeys.all, 'current'] as const,
};
export const planQueryKeys = {
    all: ['plans'] as const,
    list: () => [...planQueryKeys.all, 'list'] as const,
};
export const paymentMethodQueryKeys = {
    all: ['payment-methods'] as const,
    list: () => [...paymentMethodQueryKeys.all, 'list'] as const,
};
