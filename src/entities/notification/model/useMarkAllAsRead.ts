'use client';

import {
    useMutation,
    useQueryClient,
    type UseMutationResult,
} from '@tanstack/react-query';

import { notificationApi } from '../api/notificationApi';
import { notificationQueryKeys } from '../api/queryKeys';

// Отметить все уведомления прочитанными
export const useMarkAllAsRead = (): UseMutationResult<void, Error, void> => {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: () => notificationApi.markAllAsRead(),
        onSuccess: () => {
            // Число перечитываем, а не ставим 0 сами: пока шёл запрос, могло прийти новое
            queryClient.invalidateQueries({
                queryKey: notificationQueryKeys.unreadCount(),
            });
            // Список сбрасываем: при следующем открытии окна старые метки New не мелькнут
            queryClient.resetQueries({ queryKey: notificationQueryKeys.list() });
        },
    });
};
