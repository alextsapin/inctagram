'use client';

import { useMutation, type UseMutationResult } from '@tanstack/react-query';

import { subscriptionApi } from '../api/subscriptionApi';

import type { CheckoutResponse, CreateCheckoutDto } from './types';

type CheckoutVariables = CreateCheckoutDto & { signal: AbortSignal };

export const useCreateCheckout = (): UseMutationResult<
    CheckoutResponse,
    Error,
    CheckoutVariables
> =>
    useMutation({
        mutationFn: ({ signal, ...dto }: CheckoutVariables) =>
            subscriptionApi.createCheckout(dto, signal),
        networkMode: 'always',
        retry: false,
    });
