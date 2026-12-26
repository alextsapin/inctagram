import 'server-only';

import { type QueryClient } from '@tanstack/react-query';

import { postQueryKeys } from '@/entities/post';
import { getUserPostsPageOnServer } from '@/entities/post/server';
import { profileQueryKeys } from '@/entities/profile';
import { getProfileOnServer } from '@/entities/profile/server';

// Чем закончилась загрузка:
// found — профиль и посты в кэше; not-found — такого профиля нет;
// error — бэкенд не ответил, в кэше ничего нет, данные загрузит браузер
export type PrefetchProfileResult = 'found' | 'not-found' | 'error';

// Пишет в лог сервера, почему не загрузились данные. Страница при ошибке всё равно
// открывается (данные загрузит браузер), поэтому без лога сбой на проде никто
// не заметит. Формат как у логов главной страницы в getMainPageData
const logServerError = (
    what: 'profile' | 'posts',
    username: string,
    error: unknown,
): void => {
    // eslint-disable-next-line no-console
    console.error(`[Profile SSR] ${what} request failed`, {
        username,
        errorName: error instanceof Error ? error.name : 'UnknownError',
        errorMessage: error instanceof Error ? error.message : String(error),
    });
};

// Кладёт в queryClient профиль и первые 8 постов, чтобы страница пришла
// с сервера уже с ними. Ключи те же, что у useProfile и useUserPostsInfinite:
// по ним браузер найдёт данные в кэше и не будет запрашивать их ещё раз
export const prefetchProfileWithPosts = async (
    queryClient: QueryClient,
    username: string,
    knownUserId?: string,
): Promise<PrefetchProfileResult> => {
    const prefetchPosts = async (userId: string): Promise<void> => {
        await queryClient
            .infiniteQuery({
                queryKey: postQueryKeys.userPosts(userId),
                queryFn: () => getUserPostsPageOnServer(userId),
                initialPageParam: null as string | null,
                getNextPageParam: lastPage => lastPage.nextCursor,
            })
            .catch((error: unknown): void => logServerError('posts', username, error));
    };

    const [profile] = await Promise.all([
        getProfileOnServer(username).catch((error: unknown) => {
            logServerError('profile', username, error);

            return undefined;
        }),
        knownUserId ? prefetchPosts(knownUserId) : Promise.resolve(),
    ]);

    if (profile === undefined) return 'error';

    if (profile === null) return 'not-found';

    queryClient.setQueryData(profileQueryKeys.detail(username), profile);

    if (knownUserId !== profile.uid) {
        await prefetchPosts(profile.uid);
    }

    return 'found';
};
