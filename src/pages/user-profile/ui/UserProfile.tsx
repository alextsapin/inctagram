'use client';

import type { JSX } from 'react';

import { useSession } from '@/entities/session';
import { PaymentStatusModal } from '@/features/manage-subscription';
import { getProfileHref, isOwnProfile } from '@/shared/config/navigation';
import { Profile } from '@/widgets/profile';
import { ProfileActions } from '@/widgets/profile-header';
import type { ProfileSkeletonVariant } from '@/widgets/profile-skeleton';

type UserProfileProps = {
    username: string;
};

const getProfileVariant = (
    username: string,
    currentUsername?: string,
): ProfileSkeletonVariant => {
    if (currentUsername === undefined) return 'guest';

    return isOwnProfile(getProfileHref(username), getProfileHref(currentUsername))
        ? 'owner'
        : 'visitor';
};

export const UserProfile = ({ username }: UserProfileProps): JSX.Element => {
    const { user } = useSession();
    const variant = getProfileVariant(username, user?.username);

    const handleFollow = (): void => {
        // Заменить на реальный вызов API (endpoint: POST /api/profile/{username}/follow)
    };

    const handleSendMessage = (): void => {
        // Заменить на реальный вызов API (endpoint: POST /api/messenger/{username})
    };

    return (
        <>
            {variant === 'owner' && <PaymentStatusModal surface="profile" />}
            <Profile
                username={username}
                variant={variant}
                actions={
                    variant !== 'guest' && (
                        <ProfileActions
                            variant={variant}
                            onFollow={handleFollow}
                            onSendMessage={handleSendMessage}
                        />
                    )
                }
            />
        </>
    );
};
