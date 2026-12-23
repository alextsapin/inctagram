'use client';

import { useEffect, useRef } from 'react';

import { useMutation, useQuery, type UseQueryResult } from '@tanstack/react-query';

import { paymentApi } from '../api/paymentApi';
import { paymentQueryKeys } from '../api/queryKeys';

import type { MyPaymentsResponse, Payment, PaymentAttempt } from './types';

export const useMyPayments = (
    page: number,
    pageSize: number,
): UseQueryResult<MyPaymentsResponse, Error> =>
    useQuery({
        queryKey: paymentQueryKeys.purchases(),
        queryFn: paymentApi.getPurchases,
        retry: false,
        select: (rows: Payment[]) => ({
            items: rows.slice((page - 1) * pageSize, page * pageSize),
            pagesCount: Math.ceil(rows.length / pageSize),
        }),
    });

export const usePaymentAttempts = (
    enabled: boolean,
): UseQueryResult<PaymentAttempt[], Error> =>
    useQuery({
        queryKey: paymentQueryKeys.attempts(),
        queryFn: paymentApi.getAttempts,
        enabled,
        staleTime: 0,
        retry: false,
        refetchOnWindowFocus: true,
        refetchOnReconnect: true,
    });

export function useReceipts(): {
    ids: string[];
    open: (id: string) => void;
    failed: boolean;
    pending: boolean;
} {
    const list = useQuery({
        queryKey: paymentQueryKeys.receipts(),
        queryFn: paymentApi.getReceipts,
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
