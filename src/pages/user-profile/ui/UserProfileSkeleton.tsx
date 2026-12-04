'use client';

import { useCurrentUser } from '@/entities/session';
import { ProfileSkeleton } from '@/widgets/profile';
import { ProfileLayout } from '@/widgets/profile-layout';

// Заглушка страницы профиля, пока сервер собирает настоящую страницу
// (app/profile/[username]/loading.tsx). Сайдбар показываем по тем же правилам,
// что в UserProfile: вошедшему пользователю, а пока пользователь загружается, его скелетон
export const UserProfileSkeleton = (): React.JSX.Element => {
    const { data: user, isError, isPending } = useCurrentUser();

    const isAuthed = Boolean(user) && !isError;

    return (
        <ProfileLayout withSidebar={isAuthed} isSidebarPending={isPending}>
            <ProfileSkeleton />
        </ProfileLayout>
    );
};
