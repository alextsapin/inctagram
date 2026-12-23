export type BillingPaginationParams = { limit?: number; offset?: number };
export type PaymentReceiptDto = {
    orderId: string;
    paidAt: string;
    provider: 'stripe' | 'yookassa';
    amount: number;
    currency: 'RUB' | 'USD';
};
export type PaymentHistoryDto = Omit<PaymentReceiptDto, 'paidAt'> & {
    paymentMethodId: number | null;
    paymentId: string | null;
    planId: number;
    planName: string;
    status:
        | 'pending'
        | 'processing'
        | 'failed'
        | 'reconciliation_required'
        | 'unpaid'
        | 'canceled'
        | 'succeeded';
    createdAt: string;
    paidAt: string | null;
    test: boolean;
};
