'use client';

import { useEffect, useRef } from 'react';

import {
    keepPreviousData,
    useMutation,
    useQuery,
    type UseQueryResult,
} from '@tanstack/react-query';
import { isCancel } from 'axios';

import { paymentApi } from '../api/paymentApi';
import { paymentQueryKeys } from '../api/queryKeys';

import type { MyPaymentsResponse } from './types';

const MAX_LIMIT = 100;

async function loadPage(
    page: number,
    pageSize: number,
    signal: AbortSignal,
): Promise<MyPaymentsResponse> {
    const offset = (page - 1) * pageSize;

    if (pageSize < MAX_LIMIT) {
        const rows = await paymentApi.fetchPurchaseRows({
            signal,
            params: { limit: pageSize + 1, offset },
        });
        const pageRows = rows.slice(0, pageSize);
        const items = paymentApi.mapPurchases(pageRows);

        return {
            items,
            hasNext: rows.length > pageSize,
            rawCount: pageRows.length,
            omitted: pageRows.length - items.length,
        };
    }

    const rows = await paymentApi.fetchPurchaseRows({
        signal,
        params: { limit: pageSize, offset },
    });
    const items = paymentApi.mapPurchases(rows);
    const current = {
        items,
        rawCount: rows.length,
        omitted: rows.length - items.length,
    };

    if (rows.length < pageSize) return { ...current, hasNext: false };

    try {
        const hasNext = await paymentApi.hasMorePurchases({
            signal,
            offset: offset + pageSize,
        });

        return { ...current, hasNext };
    } catch (error) {
        if (signal.aborted || isCancel(error)) throw error;

        // Probe failure must not hide the current page; allow retry via next page.
        return { ...current, hasNext: true };
    }
}

export const useMyPayments = (
    page: number,
    pageSize: number,
): UseQueryResult<MyPaymentsResponse, Error> => {
    const params = { limit: pageSize, offset: (page - 1) * pageSize };

    return useQuery({
        queryKey: paymentQueryKeys.purchases(params),
        queryFn: ({ signal }) => loadPage(page, pageSize, signal),
        placeholderData: keepPreviousData,
        retry: false,
    });
};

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
