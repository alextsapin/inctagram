export type PlanResponseDto = {
    id: number;
    name: string;
    price: number;
    expTime: 'PT5M' | 'P1M' | 'P3M' | 'P1Y';
    type: string;
    createdAt: string;
};
export type PaymentMethodResponseDto = { id: number; method: string; createdAt: string };
export type PaymentProviderType = 'stripe' | 'yookassa';
export type StartSubscriptionDto = {
    provider?: PaymentProviderType;
    paymentMethodId?: number;
    autoRenew?: boolean;
    planId: number;
    requestId: string;
};
export const checkoutStatuses = [
    'queued',
    'pending',
    'reconciliation_required',
    'succeeded',
    'canceled',
    'failed',
] as const;
export type CheckoutStatus = (typeof checkoutStatuses)[number];
export type SubscriptionCheckoutDto = {
    orderId: string;
    paymentId: string | null;
    status: CheckoutStatus;
    autoRenew: boolean;
    provider: PaymentProviderType;
    currency: 'RUB' | 'USD';
    amount: number;
    checkoutUrl: string | null;
};
export type SubscriptionStateDto = { autoRenew: boolean; businessUntil: string | null };
