'use client';

import { useRouter } from 'next/navigation';

import { useOwnProfile } from '@/entities/profile';
import { ProfilePhoto } from '@/features/change-profile-photo';
import { EditProfileForm } from '@/features/edit-profile';
import { Alert } from '@/shared/ui/alert';
import { Spinner } from '@/shared/ui/spinner';

import css from './edit-profile.module.scss';

export const EditProfile = (): React.JSX.Element => {
    // Свой профиль: в нём все поля формы, включая имя и дату рождения
    const { data: profile, isPending, error } = useOwnProfile();
    const router = useRouter();

    if (isPending) {
        return (
            <div className={css['spinner-container']}>
                <Spinner size={70} />
            </div>
        );
    }

    if (!profile) {
        return (
            <Alert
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
