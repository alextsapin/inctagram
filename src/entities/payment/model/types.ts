/** Historical purchase row — provider/currency may include unknown API values. */
export type Payment = {
    orderId: string;
    provider: string;
    paidAt: string | null;
    planName: string;
    amount: number | null;
    currency: string;
};
export type MyPaymentsResponse = {
    items: Payment[];
    hasNext: boolean;
    rawCount: number;
    omitted: number;
};
