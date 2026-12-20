'use client';

import { useRouter } from 'next/navigation';

import { useOwnProfile } from '@/entities/profile';
import { ProfilePhoto } from '@/features/change-profile-photo';
import { EditProfileForm, EditProfileFormSkeleton } from '@/features/edit-profile';
import { Alert } from '@/shared/ui/alert';

export const EditProfile = (): React.JSX.Element => {
    // Свой профиль: в нём все поля формы, включая имя и дату рождения
    const { data: profile, isPending, error } = useOwnProfile();
    const router = useRouter();

    if (isPending) {
        return <EditProfileFormSkeleton />;
    }

    if (!profile) {
        return (
            <Alert
                global
                open
                onClose={() => router.replace('/')}
                type="error"
                message={error?.message || 'Failed to load profile'}
            />
        );
    }

    return (
        <EditProfileForm
            profile={profile}
            photo={<ProfilePhoto avatar={profile.avatar} />}
        />
    );
};
