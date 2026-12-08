'use client';

import { keepPreviousData, useQuery, type UseQueryResult } from '@tanstack/react-query';

import { paymentApi } from '../api/paymentApi';
import { paymentQueryKeys } from '../api/queryKeys';

import type { MyPaymentsResponse } from './types';

// История платежей пользователя (GET /api/v1/billing/payments).
// placeholderData: keepPreviousData — при смене страницы таблица продолжает
// показывать предыдущую страницу, пока грузится новая, и не мигает пустотой.
export const useMyPayments = (
    page: number,
    pageSize: number,
): UseQueryResult<MyPaymentsResponse, Error> =>
    useQuery({
        queryKey: paymentQueryKeys.list(page, pageSize),
        queryFn: () => paymentApi.getMyPayments({ page, pageSize }),
        placeholderData: keepPreviousData,
    });
