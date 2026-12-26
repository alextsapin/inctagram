'use client';

import {
    useMutation,
    useQueryClient,
    type MutationKey,
    type UseMutationResult,
} from '@tanstack/react-query';

import { subscriptionQueryKeys } from '../api/queryKeys';
import { subscriptionApi } from '../api/subscriptionApi';

import { getCheckoutSessionSignal } from './checkoutContext';

type Options = {
    mutationKey?: MutationKey;
    onSuccess?: (session: AbortSignal) => Promise<void>;
};

export const useCancelSubscription = ({
    mutationKey,
    onSuccess,
}: Options = {}): UseMutationResult<void, Error, void, AbortSignal> => {
    const queryClient = useQueryClient();
    const signal = getCheckoutSessionSignal();

    return useMutation({
        mutationKey,
        retry: false,
        networkMode: 'always',
        onMutate: () => signal,
        mutationFn: () => subscriptionApi.cancelSubscription(signal),
        onSuccess: async (_, __, session) => {
            if (session.aborted) return;

            await Promise.allSettled([
                queryClient.invalidateQueries({
                    queryKey: subscriptionQueryKeys.current(),
                    refetchType: 'all',
                }),
                onSuccess?.(session),
            ]);
        },
    });
};
