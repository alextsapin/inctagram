export const notificationQueryKeys = {
    // Общее начало ключей: инвалидация all обновит и список, и число
    all: ['notifications'] as const,

    // Список для useInfiniteQuery: в кэше лежат страницы, а не массив уведомлений
    list: () => [...notificationQueryKeys.all, 'list'] as const,

    // Число непрочитанных
    unreadCount: () => [...notificationQueryKeys.all, 'unread-count'] as const,
};
