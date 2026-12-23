export type Payment = {
    orderId: string;
    provider: string;
    paidAt: string | null;
    planName: string;
    amount: number;
    currency: string;
};
export type PaymentAttempt = { orderId: string; status: string };
export type MyPaymentsResponse = { items: Payment[]; pagesCount: number };
