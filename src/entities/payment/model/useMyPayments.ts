'use client';

import { useEffect, useRef } from 'react';

import { useMutation, useQuery, type UseQueryResult } from '@tanstack/react-query';

import type { BillingPaginationParams } from '../api/dto';
import { paymentApi } from '../api/paymentApi';
import { paymentQueryKeys } from '../api/queryKeys';

import type { MyPaymentsResponse, PaymentAttempt } from './types';

export const useMyPayments = (
    page: number,
    pageSize: number,
): UseQueryResult<MyPaymentsResponse, Error> => {
    const params = { limit: pageSize, offset: (page - 1) * pageSize };

    return useQuery({
        queryKey: paymentQueryKeys.purchases(params),
        queryFn: async ({ signal }) => {
            const items = await paymentApi.getPurchases({ signal, params });
            const hasNext =
                items.length === pageSize &&
                (
                    await paymentApi.getPurchases({
                        signal,
                        params: { limit: 1, offset: params.offset + pageSize },
                    })
                ).length > 0;

            return { items, hasNext };
        },
        retry: false,
    });
};

export const usePaymentAttempts = (
    params: BillingPaginationParams,
): UseQueryResult<PaymentAttempt[], Error> =>
    useQuery({
        queryKey: paymentQueryKeys.attempts(params),
        queryFn: ({ signal }) => paymentApi.getAttempts({ signal, params }),
        retry: false,
    });

export function useReceipts(
    page: number,
    pageSize: number,
): {
    ids: string[];
    open: (id: string) => void;
    failed: boolean;
    pending: boolean;
} {
    const params = { limit: pageSize, offset: (page - 1) * pageSize };
    const list = useQuery({
        queryKey: paymentQueryKeys.receipts(params),
        queryFn: ({ signal }) => paymentApi.getReceipts({ signal, params }),
        retry: false,
    });
    const request = useRef<AbortController | null>(null);

    useEffect(() => () => request.current?.abort(), []);
    const link = useMutation({
        retry: false,
        networkMode: 'always',
        mutationFn: async (id: string) => {
            if (request.current && !request.current.signal.aborted) return;
            const controller = new AbortController();

            request.current = controller;
            try {
                const href = await paymentApi.receiptLink(id, controller.signal);

                if (!controller.signal.aborted) window.location.assign(href);
            } finally {
                request.current = null;
            }
        },
    });

    return {
        ids: list.data ?? [],
        open: link.mutate,
        failed: link.isError,
        pending: link.isPending,
    };
}
