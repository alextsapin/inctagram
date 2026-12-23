export const paymentQueryKeys = {
    all: ['payments'] as const,
    attempts: () => [...paymentQueryKeys.all, 'attempts'] as const,
    purchases: () => [...paymentQueryKeys.all, 'purchases'] as const,
    receipts: () => [...paymentQueryKeys.all, 'receipts'] as const,
};
