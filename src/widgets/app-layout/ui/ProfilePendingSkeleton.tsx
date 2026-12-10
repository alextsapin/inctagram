import { ProfileSkeleton } from '@/widgets/profile-skeleton';

import css from './app-layout.module.scss';

export const ProfilePendingSkeleton = (): React.JSX.Element => (
    <div className={css['profile-pending']}>
        <div className={css['profile-preview']}>
            <ProfileSkeleton variant="owner" />
        </div>
    </div>
);
