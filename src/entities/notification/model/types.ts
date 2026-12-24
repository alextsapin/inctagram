// Одно уведомление из списка.
export type NotificationItem = {
    id: string;
    // Готовый текст на английском, его присылает бэкенд
    message: string;
    isRead: boolean;
    // Дата создания в ISO 8601, например '2026-12-21T10:00:00.000Z'
    createdAt: string;
};

// Ответ GET /api/v1/notifications: одна страница списка.
export type NotificationsPage = {
    items: NotificationItem[];
    // Курсор следующей страницы. null: страница последняя
    nextCursor: string | null;
};
