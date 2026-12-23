import type { BillingPaginationParams } from './dto';

export const paymentQueryKeys = {
    all: ['payments'] as const,
    attempts: (params: BillingPaginationParams = {}) =>
        [...paymentQueryKeys.all, 'attempts', params] as const,
    purchases: (params: BillingPaginationParams = {}) =>
        [...paymentQueryKeys.all, 'purchases', params] as const,
    receipts: (params: BillingPaginationParams = {}) =>
        [...paymentQueryKeys.all, 'receipts', params] as const,
};
