import type { PaymentHistoryDto } from '../api/dto';

export type Payment = Pick<
    PaymentHistoryDto,
    'orderId' | 'provider' | 'paidAt' | 'planName' | 'amount' | 'currency'
>;
export type PaymentAttempt = Pick<PaymentHistoryDto, 'orderId' | 'status'>;
export type MyPaymentsResponse = { items: Payment[]; hasNext: boolean };
