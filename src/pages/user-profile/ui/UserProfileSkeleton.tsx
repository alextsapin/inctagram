'use client';

import { useCurrentUser } from '@/entities/session';
import { ProfileLayout } from '@/widgets/profile-layout';
import { ProfileSkeleton } from '@/widgets/profile-skeleton';

// Заглушка всей страницы профиля: сайдбар и скелетон профиля. Сайдбар показываем
// по тем же правилам, что в UserProfile: вошедшему пользователю, а пока пользователь
// загружается, его скелетон.
// Сейчас не подключена: app/profile/[username]/loading.tsx убран, потому что с ним
// несуществующий профиль отвечает 200, а не 404 (см. docs/tanstack-query.md)
export const UserProfileSkeleton = (): React.JSX.Element => {
    const { data: user, isError, isPending } = useCurrentUser();

    const isAuthed = Boolean(user) && !isError;

    return (
        <ProfileLayout withSidebar={isAuthed} isSidebarPending={isPending}>
            <ProfileSkeleton />
        </ProfileLayout>
    );
};
