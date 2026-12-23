export type Plan = {
    id: number;
    name: string;
    durationDays: number;
    price: number;
    currency: string;
};

export type PaymentMethod = { id: number; provider: 'stripe'; name: string };
export type CurrentSubscription = {
    planId: number;
    endsAt: string | null;
    nextPaymentAt: string | null;
    autoRenew: boolean | null;
};
export type CurrentSubscriptionResponse = {
    userId: string;
    subscription: CurrentSubscription | null;
    canPurchase: boolean | null;
};
export type CheckoutStatus = 'PENDING' | 'PAID' | 'FAILED';
export type CreateCheckoutDto = {
    planId: number;
    provider: PaymentMethod['provider'];
    requestId: string;
    autoRenew: false;
};
export type CheckoutResponse = { orderId: string; checkoutUrl?: string };
