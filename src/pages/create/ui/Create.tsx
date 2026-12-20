'use client';

import { useEffect } from 'react';

import { useRouter } from 'next/navigation';

import { useSession } from '@/entities/session';
import { CreatePostWindow } from '@/features/create-post';
import { Alert } from '@/shared/ui/alert';

type CreateProps = {
    isModal?: boolean;
};

export const Create = ({ isModal }: CreateProps): React.JSX.Element | null => {
    const router = useRouter();
    const session = useSession();
    const { status, user } = session;
    const isGuest = status === 'guest' || status === 'unauthorized';

    // Создавать посты может только вошедший пользователь
    useEffect(() => {
        if (isGuest) {
            router.replace('/');
        }
    }, [isGuest, router]);

    const handleClose = (): void => {
        // Окно поверх страницы: возвращаемся туда, откуда открыли.
        // Отдельная страница: возвращаться может быть некуда, поэтому ведём на главную
        if (isModal) {
            router.back();
        } else {
            router.push('/');
        }
    };

    if (!user) {
        if (status === 'api-error') {
            return (
                <Alert
                    global
                    open
                    onClose={handleClose}
                    message={session.error.message || 'Failed to load user'}
                />
            );
        }

        return null;
    }

    // После публикации, Save draft и Discard ведём в профиль автора
    const handleGoToProfile = (): void => {
        router.push(`/profile/${user.username}`);
    };

    return (
        <CreatePostWindow
            userId={user.userId}
            username={user.username}
            onClose={handleClose}
            onGoToProfile={handleGoToProfile}
        />
    );
};
