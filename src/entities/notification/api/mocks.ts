import type { NotificationItem, NotificationsPage } from '../model/types';

const MOCK_COUNT = 25;
const MOCK_UNREAD_COUNT = 3;
const PAGE_SIZE = 10;
const DELAY_MS = 400;
const DAY_MS = 86_400_000;

const MESSAGES = [
    'Your next payment will be charged in 1 day',
    'Your subscription expires in 7 days',
    'Your subscription expires in 1 day',
    'Your subscription has been activated and is valid until 21.01.2027',
];

// Новые сверху, по одному уведомлению в день, первые три не прочитаны
const createNotifications = (): NotificationItem[] =>
    Array.from({ length: MOCK_COUNT }, (_, index) => ({
        id: `mock-${index}`,
        message: MESSAGES[index % MESSAGES.length],
        isRead: index >= MOCK_UNREAD_COUNT,
        createdAt: new Date(Date.now() - index * DAY_MS).toISOString(),
    }));

// Вместо базы данных: живёт в памяти, после перезагрузки страницы всё сначала
let notifications = createNotifications();

// Вернуть моки в начальное состояние
export const resetMockNotifications = (): void => {
    notifications = createNotifications();
};

// Имитация сети
const wait = (): Promise<void> =>
    new Promise(resolve => {
        setTimeout(resolve, DELAY_MS);
    });

export const getMockNotifications = async (
    cursor: string | null,
): Promise<NotificationsPage> => {
    await wait();

    // Курсор в моках: id последнего уведомления предыдущей страницы
    const start = cursor
        ? notifications.findIndex(notification => notification.id === cursor) + 1
        : 0;
    const items = notifications.slice(start, start + PAGE_SIZE);
    const hasMore = start + PAGE_SIZE < notifications.length;

    return { items, nextCursor: hasMore ? items[items.length - 1].id : null };
};

export const getMockUnreadCount = async (): Promise<number> => {
    await wait();

    return notifications.filter(notification => !notification.isRead).length;
};

export const markAllMockAsRead = async (): Promise<void> => {
    await wait();

    // Создаём копии, а не пишем isRead = true в старые объекты: они же лежат
    // в кэше TanStack Query, и список не заметил бы изменений
    notifications = notifications.map(notification => ({
        ...notification,
        isRead: true,
    }));
};
