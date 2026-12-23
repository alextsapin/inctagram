import { instance } from '@/shared/api';

import type { Payment, PaymentAttempt } from '../model/types';

import type {
    BillingPaginationParams,
    PaymentReceiptDto,
    PaymentHistoryDto,
} from './dto';

type Input = { signal: AbortSignal; params?: BillingPaginationParams };
const time = (row: Payment): number => (row.paidAt ? Date.parse(row.paidAt) : -Infinity);

export const paymentApi = {
    async getAttempts({ signal, params }: Input): Promise<PaymentAttempt[]> {
        const { data } = await instance.get<PaymentHistoryDto[]>(
            '/api/v1/billing/payments',
            {
                signal,
                params,
            },
        );

        return data.map(({ orderId, status }) => ({ orderId, status }));
    },
    async getPurchases({ signal, params }: Input): Promise<Payment[]> {
        const { data } = await instance.get<PaymentHistoryDto[]>(
            '/api/v1/billing/purchases',
            {
                signal,
                params,
            },
        );

        return data
            .map(({ orderId, provider, paidAt, planName, amount, currency }) => {
                if (
                    typeof orderId !== 'string' ||
                    !orderId ||
                    typeof planName !== 'string' ||
                    (provider !== 'stripe' && provider !== 'yookassa') ||
                    !Number.isSafeInteger(amount) ||
                    !['RUB', 'USD'].includes(currency)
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
    async getReceipts({ signal, params }: Input): Promise<string[]> {
        const { data } = await instance.get<PaymentReceiptDto[]>(
            '/api/v1/billing/receipts',
            {
                signal,
                params,
            },
        );

        return data
            .map(row => row.orderId)
            .filter(id => typeof id === 'string' && !!id && !['.', '..'].includes(id));
    },
    async receiptLink(orderId: string, signal: AbortSignal): Promise<string> {
        if (!orderId || ['.', '..'].includes(orderId)) throw new Error('Invalid order');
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
