export const profileQueryKeys = {
    all: ['profiles'] as const,

    // Ключ профиля конкретного пользователя (шапка профиля).
    // Используется обычным useQuery (не useInfiniteQuery), форма кэша — Profile | null.
    detail: (username: string) => [...profileQueryKeys.all, 'detail', username] as const,

    // Свой профиль для формы настроек (GET /api/v1/profile).
    // Лежит внутри all, поэтому инвалидация profileQueryKeys.all обновит и его
    own: () => [...profileQueryKeys.all, 'own'] as const,
};
