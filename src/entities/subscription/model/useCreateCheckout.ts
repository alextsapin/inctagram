'use client';

import { useMutation, type UseMutationResult } from '@tanstack/react-query';

import { subscriptionApi } from '../api/subscriptionApi';

import type { CheckoutResponse, CreateCheckoutDto } from './types';

type CheckoutVariables = CreateCheckoutDto & { attemptId?: string; signal?: AbortSignal };

/**
 * Создаёт платёжную сессию через `POST /api/v1/billing/checkout`.
 *
 * Возвращает `{ checkoutId, checkoutUrl }` — идентификатор для сверки статуса
 * и ссылку на страницу оплаты. Редирект делает экран оплаты, хук только
 * создаёт сессию.
 *
 * Кэш не трогает: в момент успеха подписка ещё не изменилась, оплата только
 * предстоит. Инвалидация нужна по факту статуса PAID.
 */
export const useCreateCheckout = (): UseMutationResult<
    CheckoutResponse,
    Error,
    CheckoutVariables
> =>
    useMutation({
        mutationFn: ({ planId, paymentMethodId, attemptId, signal }: CheckoutVariables) =>
            subscriptionApi.createCheckout(
                { planId, paymentMethodId },
                attemptId,
                signal,
            ),
        networkMode: 'always',
        retry: false,
    });
