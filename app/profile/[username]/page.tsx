import { dehydrate, HydrationBoundary } from '@tanstack/react-query';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { getProfileOnServer } from '@/entities/profile/server';
import { UserProfile } from '@/pages/user-profile';
import { createQueryClient } from '@/shared/api';
import { prefetchProfileWithPosts } from '@/widgets/profile/server';

type ProfilePageProps = {
    params: Promise<{ username: string }>;
};

const DEFAULT_TITLE = 'Profile | Inctagram';
const DEFAULT_DESCRIPTION = 'Profile on Inctagram';

export const generateMetadata = async ({
    params,
}: ProfilePageProps): Promise<Metadata> => {
    const { username } = await params;
    // cache() в getProfileOnServer склеивает этот запрос с запросом страницы:
    // за одно открытие страницы профиль запрашивается у бэкенда один раз
    const profile = await getProfileOnServer(username).catch(() => null);

    if (!profile) {
        return { title: DEFAULT_TITLE, description: DEFAULT_DESCRIPTION };
    }

    return {
        title: `${profile.username} | Inctagram`,
        description: profile.description ?? `Profile of ${profile.username} on Inctagram`,
    };
};

const ProfilePage = async ({ params }: ProfilePageProps): Promise<React.JSX.Element> => {
    const { username } = await params;
    const queryClient = createQueryClient();
    const result = await prefetchProfileWithPosts(queryClient, username);

    // 'error' не превращаем в 404: бэкенд не ответил, страница открывается,
    // а профиль и посты догрузит браузер
    if (result === 'not-found') {
        notFound();
    }

    return (
        <HydrationBoundary state={dehydrate(queryClient)}>
            <UserProfile username={username} />
        </HydrationBoundary>
    );
};

export default ProfilePage;
