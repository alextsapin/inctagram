import { instance } from '@/shared/api';

import type { Payment, PaymentAttempt } from '../model/types';

type PaymentDto = PaymentAttempt & {
    provider: string;
    paymentMethodId: number;
    paymentId?: string | null;
    planId: number;
    planName: string;
    amount: number;
    currency: string;
    createdAt: string;
    paidAt?: string | null;
    test: boolean;
};
type ReceiptDto = { orderId: string };
const time = (row: Payment): number => (row.paidAt ? Date.parse(row.paidAt) : -Infinity);

export const paymentApi = {
    async getAttempts({ signal }: { signal: AbortSignal }): Promise<PaymentAttempt[]> {
        const { data } = await instance.get<PaymentDto[]>('/api/v1/billing/payments', {
            signal,
        });

        return data.map(({ orderId, status }) => ({ orderId, status }));
    },
    async getPurchases({ signal }: { signal: AbortSignal }): Promise<Payment[]> {
        const { data } = await instance.get<PaymentDto[]>('/api/v1/billing/purchases', {
            signal,
        });

        return data
            .map(({ orderId, provider, paidAt, planName, amount, currency }) => {
                if (
                    typeof orderId !== 'string' ||
                    !orderId ||
                    typeof planName !== 'string' ||
                    typeof provider !== 'string'
                )
                    throw new Error('Invalid purchase');

                return {
                    orderId,
                    provider,
                    planName,
                    amount,
                    currency,
                    paidAt: paidAt && Number.isFinite(Date.parse(paidAt)) ? paidAt : null,
                };
            })
            .sort((a, b) => time(b) - time(a));
    },
    async getReceipts({ signal }: { signal: AbortSignal }): Promise<string[]> {
        const { data } = await instance.get<ReceiptDto[]>('/api/v1/billing/receipts', {
            signal,
        });

        return data
            .map(row => row.orderId)
            .filter(id => typeof id === 'string' && !!id && !['.', '..'].includes(id));
    },
    async receiptLink(orderId: string, signal: AbortSignal): Promise<string> {
        const { headers } = await instance.get(
            `/api/v1/billing/receipts/${encodeURIComponent(orderId)}`,
            {
                baseURL: '',
                headers: { 'X-Receipt-Link': '1' },
                signal,
                adapter: 'fetch',
                fetchOptions: { redirect: 'error' },
            },
        );
        const url = new URL(headers['x-receipt-link']);

        if (url.protocol !== 'https:' || url.username || url.password)
            throw new Error('Invalid receipt URL');

        return url.href;
    },
};
