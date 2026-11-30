'use client';

import type { JSX } from 'react';

import Link from 'next/link';

import { useCurrentUser } from '@/entities/session';
import myProfileCss from '@/pages/my-profile/ui/my-profile.module.scss';
import { Button } from '@/shared/ui/button';
import { Skeleton } from '@/shared/ui/skeleton';
import { Profile } from '@/widgets/profile';

const ACTION_BUTTON_WIDTH = 168;
const ACTION_BUTTON_HEIGHT = 36;
const ACTION_BUTTON_RADIUS = 2;

type UserProfileProps = {
    username: string;
};

export const UserProfile = ({ username }: UserProfileProps): JSX.Element => {
    const { data: user, isError, isPending } = useCurrentUser();

    const isAuthed = Boolean(user) && !isError;

    const isMyProfile =
        isAuthed && user?.username.toLowerCase() === username.toLowerCase();

    const handleFollow = (): void => {
        // Заменить на реальный вызов API (endpoint: POST /api/profile/{username}/follow)
    };

    const handleSendMessage = (): void => {
        // Заменить на реальный вызов API (endpoint: POST /api/messenger/{username})
    };

    let actions: React.JSX.Element | undefined;

    if (isPending) {
        actions = (
            <Skeleton
                width={ACTION_BUTTON_WIDTH}
                height={ACTION_BUTTON_HEIGHT}
                borderRadius={ACTION_BUTTON_RADIUS}
            />
        );
    } else if (isMyProfile) {
        actions = (
            <Link href="/profile/settings" className={myProfileCss['settings-link']}>
                Profile Settings
            </Link>
        );
    } else if (isAuthed) {
        actions = (
            <>
                <Button onClick={handleFollow}>Follow</Button>
                <Button variant="secondary" onClick={handleSendMessage}>
                    Send Message
                </Button>
            </>
        );
    }

    return (
        <Profile
            username={username}
            withSidebar={isAuthed}
            isSidebarPending={isPending}
            actions={actions}
        />
    );
};
