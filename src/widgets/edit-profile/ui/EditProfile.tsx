'use client';

import { useRouter } from 'next/navigation';

import { useProfile } from '@/entities/profile';
import { ProfilePhoto } from '@/features/change-profile-photo';
import { EditProfileForm } from '@/features/edit-profile';
import { Alert } from '@/shared/ui/alert';
import { Spinner } from '@/shared/ui/spinner';

import css from './edit-profile.module.scss';

type EditProfileProps = {
    username: string;
};

export const EditProfile = ({ username }: EditProfileProps): React.JSX.Element => {
    const { data: profile, isPending, isError, error } = useProfile(username);
    const router = useRouter();

    if (isPending) {
        return (
            <div className={css['spinner-container']}>
                <Spinner size={70} />
            </div>
        );
    }

    if (isError || !profile) {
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
            user={profile}
            photo={<ProfilePhoto avatar={profile.avatar} />}
        />
    );
};
