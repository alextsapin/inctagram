'use client';

import {
    useMutation,
    useQueryClient,
    type UseMutationResult,
} from '@tanstack/react-query';

import { subscriptionQueryKeys } from '../api/queryKeys';
import { subscriptionApi } from '../api/subscriptionApi';

// Отмена подписки (POST /api/v1/billing/subscription/cancel).
// ПОДТВЕРЖДЕНО: путь и сигнатура без id — мутация без аргументов.
export const useCancelSubscription = (): UseMutationResult<void, Error, void> => {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: () => subscriptionApi.cancelSubscription(),
        onSuccess: () =>
            queryClient.invalidateQueries({
                queryKey: subscriptionQueryKeys.current(),
            }),
    });
};
