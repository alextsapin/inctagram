import { instance } from '@/shared/api';

import type { Payment } from '../model/types';

import type { BillingPaginationParams, PaymentReceiptDto } from './dto';

type Input = { signal: AbortSignal; params?: BillingPaginationParams };
const time = (row: Payment): number => (row.paidAt ? Date.parse(row.paidAt) : -Infinity);

export function normalizePurchase(value: unknown): Payment | null {
    if (!value || typeof value !== 'object') return null;
    const row = value as Record<string, unknown>;
    const { orderId, provider, paidAt, planName, amount, currency } = row;

    if (
        typeof orderId !== 'string' ||
        !orderId ||
        typeof planName !== 'string' ||
        typeof provider !== 'string' ||
        !provider.trim() ||
        typeof currency !== 'string' ||
        !currency.trim() ||
        typeof amount !== 'number' ||
        !Number.isSafeInteger(amount)
    )
        return null;

    return {
        orderId,
        provider,
        planName,
        amount,
        currency,
        paidAt:
            typeof paidAt === 'string' && Number.isFinite(Date.parse(paidAt))
                ? paidAt
                : null,
    };
}

function toPayments(data: unknown[]): Payment[] {
    return data
        .map(normalizePurchase)
        .filter((row): row is Payment => row !== null)
        .sort((a, b) => time(b) - time(a));
}

export const paymentApi = {
    async fetchPurchaseRows({ signal, params }: Input): Promise<unknown[]> {
        const { data } = await instance.get<unknown>('/api/v1/billing/purchases', {
            signal,
            params,
        });

        if (!Array.isArray(data)) throw new Error('Invalid purchases');

        return data;
    },
    async getPurchases({ signal, params }: Input): Promise<Payment[]> {
        return toPayments(await paymentApi.fetchPurchaseRows({ signal, params }));
    },
    /** Existence probe — does not normalize payment rows. */
    async hasMorePurchases({
        signal,
        offset,
    }: {
        signal: AbortSignal;
        offset: number;
    }): Promise<boolean> {
        const data = await paymentApi.fetchPurchaseRows({
            signal,
            params: { limit: 1, offset },
        });

        return data.length > 0;
    },
    mapPurchases(rows: unknown[]): Payment[] {
        return toPayments(rows);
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
