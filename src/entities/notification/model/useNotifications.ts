'use client';

import { useInfiniteQuery } from '@tanstack/react-query';

import { notificationApi } from '../api/notificationApi';
import { notificationQueryKeys } from '../api/queryKeys';

import type { NotificationItem } from './types';

type UseNotifications = {
    notifications: NotificationItem[];
    fetchNextPage: () => Promise<unknown>;
    hasNextPage: boolean;
    // Идёт любая загрузка, в том числе фоновое обновление списка
    isFetching: boolean;
    // Грузится следующая страница
    isFetchingNextPage: boolean;
    // Первая загрузка, показать ещё нечего
    isLoading: boolean;
    isError: boolean;
    // Не загрузилась именно следующая страница, прежние уведомления на месте
    isFetchNextPageError: boolean;
    refetch: () => void;
};

// Список уведомлений с подгрузкой по страницам
export const useNotifications = (): UseNotifications => {
    const {
        data,
        fetchNextPage,
        hasNextPage,
        isFetching,
        isFetchingNextPage,
        isLoading,
        isError,
        isFetchNextPageError,
        refetch,
    } = useInfiniteQuery({
        queryKey: notificationQueryKeys.list(),
        queryFn: ({ pageParam }) => notificationApi.getNotifications(pageParam),
        initialPageParam: null as string | null,
        // null в nextCursor означает, что страниц больше нет: hasNextPage станет false
        getNextPageParam: lastPage => lastPage.nextCursor,
    });

    // Все загруженные страницы одним массивом
    const notifications = data?.pages.flatMap(page => page.items) ?? [];

    return {
        notifications,
        fetchNextPage,
        hasNextPage,
        isFetching,
        isFetchingNextPage,
        isLoading,
        isError,
        isFetchNextPageError,
        refetch,
    };
};
