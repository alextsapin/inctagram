'use client';

import {
    useMutation,
    type UseMutationResult,
    useQueryClient,
} from '@tanstack/react-query';

import { subscriptionQueryKeys } from '../api/queryKeys';
import { subscriptionApi } from '../api/subscriptionApi';

/**
 * Переключает автопродление через `PUT /api/v1/billing/subscription`.
 *
 * При успехе инвалидирует текущую подписку. Промис инвалидации возвращаем:
 * мутация завершится только после перезапроса данных, иначе чекбокс успеет
 * мигнуть старым значением (тот же приём, что в `useDeleteAvatar`).
 */
export const useUpdateAutoRenewal = (): UseMutationResult<void, Error, boolean> => {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: (autoRenewal: boolean) =>
            subscriptionApi.updateAutoRenewal(autoRenewal),

        onSuccess: () =>
            queryClient.invalidateQueries({
                queryKey: subscriptionQueryKeys.current(),
            }),
    });
};
