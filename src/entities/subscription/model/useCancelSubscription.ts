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

// Отмена подписки (POST /api/v1/billing/subscription/cancel).
export const useCancelSubscription = ({
    mutationKey,
    onSuccess,
}: Options = {}): UseMutationResult<void, Error, void, AbortSignal> => {
    const queryClient = useQueryClient();

    return useMutation({
        mutationKey,
        retry: false,
        // Не оставляем POST в очереди до восстановления сети в другой сессии.
        networkMode: 'always',
        onMutate: () => getCheckoutSessionSignal(),
        mutationFn: () => subscriptionApi.cancelSubscription(),
        onSuccess: async (_, __, session) => {
            if (session.aborted) return;

            // POST уже выполнен. Ошибка перечитывания данных не должна отменять его успех.
            await Promise.allSettled([
                queryClient.invalidateQueries({
                    queryKey: subscriptionQueryKeys.current(),
                    // При возврате на вкладку не показываем устаревший canCancel.
                    refetchType: 'all',
                }),
                onSuccess?.(session),
            ]);
        },
    });
};
