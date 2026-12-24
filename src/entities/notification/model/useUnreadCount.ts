'use client';

import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { notificationApi } from '../api/notificationApi';
import { notificationQueryKeys } from '../api/queryKeys';

// Число непрочитанных уведомлений. В data сразу число, например 3
export const useUnreadCount = (): UseQueryResult<number, Error> =>
    useQuery({
        queryKey: notificationQueryKeys.unreadCount(),
        queryFn: () => notificationApi.getUnreadCount(),
    });
