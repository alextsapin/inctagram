'use client';

import { useEffect } from 'react';

import { useRouter } from 'next/navigation';

import { useSession } from '@/entities/session';
import { Button } from '@/shared/ui/button';

import css from './my-profile.module.scss';

// /profile — служебный маршрут без собственного содержимого: авторизованного
// пользователя отправляем в его профиль, гостя — на главную.
export const ProfileRedirect = (): React.JSX.Element => {
    const router = useRouter();
    const { user, status, refetch } = useSession();
    const username = user?.username;

    useEffect(() => {
        if (status === 'pending' || status === 'api-error') {
            return;
        }

        router.replace(username ? `/profile/${encodeURIComponent(username)}` : '/');
    }, [status, username, router]);

    if (status === 'api-error') {
        return (
            <div className={css.message} role="alert">
                Failed to load profile.
                <Button
                    onClick={() => {
                        refetch();
                    }}
                >
                    Retry
                </Button>
            </div>
        );
    }

    return (
        <p className={css.message} role="status">
            Loading profile…
        </p>
    );
};
