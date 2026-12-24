import { instance } from '@/shared/api';

import type { NotificationsPage } from '../model/types';

import {
    getMockNotifications,
    getMockUnreadCount,
    markAllMockAsRead,
    resetMockNotifications,
} from './mocks';

// TODO: поставить false, когда бэкенд добавит /api/v1/notifications.
// mocks.ts и clearNotificationMocks удалить позже, когда и сокет станет настоящим:
// мок сокета тоже работает с этими данными
const USE_MOCKS = true;

// Вызываем при выходе из аккаунта: моки лежат в памяти вкладки, и без сброса
// следующий пользователь увидел бы состояние предыдущего
export const clearNotificationMocks = (): void => {
    if (USE_MOCKS) {
        resetMockNotifications();
    }
};

export const notificationApi = {
    // GET /api/v1/notifications?cursor=: уведомления за 30 дней, новые сверху.
    // cursor = null запрашивает первую страницу. Размер страницы задаёт бэкенд: 10
    async getNotifications(cursor: string | null): Promise<NotificationsPage> {
        if (USE_MOCKS) {
            return getMockNotifications(cursor);
        }

        const { data } = await instance.get<NotificationsPage>('/api/v1/notifications', {
            params: cursor ? { cursor } : undefined,
        });

        return data;
    },

    // GET /api/v1/notifications/unread-count: число непрочитанных
    async getUnreadCount(): Promise<number> {
        if (USE_MOCKS) {
            return getMockUnreadCount();
        }

        const { data } = await instance.get<{ count: number }>(
            '/api/v1/notifications/unread-count',
        );

        return data.count;
    },

    // PUT /api/v1/notifications/read-all: прочитать все. Без тела, ответ 204
    async markAllAsRead(): Promise<void> {
        if (USE_MOCKS) {
            return markAllMockAsRead();
        }

        await instance.put('/api/v1/notifications/read-all');
    },
};
