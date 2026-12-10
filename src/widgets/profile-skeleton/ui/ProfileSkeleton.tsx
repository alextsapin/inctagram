import { PostGridSkeleton } from '@/entities/post';
import { Skeleton } from '@/shared/ui/skeleton';

import css from './profile-skeleton.module.scss';

const NAME_HEIGHT = 36;
const LINE_HEIGHT = 24;
const ACTION_WIDTH = 168;
const STAT_WIDTH = 72;
const STAT_HEIGHT = 48;

export const ProfileSkeleton = ({
    showActions = true,
}: {
    showActions?: boolean;
}): React.JSX.Element => (
    <div role="status" aria-label="Loading profile">
        <div className={css.layout}>
            <div className={css.info}>
                <div className={css.avatar}>
                    <Skeleton height="100%" borderRadius="50%" />
                </div>
                <div className={css.content}>
                    <div className={css['name-row']}>
                        <Skeleton width="30%" height={NAME_HEIGHT} />
                        {showActions && (
                            <Skeleton width={ACTION_WIDTH} height={NAME_HEIGHT} />
                        )}
                    </div>
                    <div className={css.stats}>
                        <Skeleton width={STAT_WIDTH} height={STAT_HEIGHT} />
                        <Skeleton width={STAT_WIDTH} height={STAT_HEIGHT} />
                        <Skeleton width={STAT_WIDTH} height={STAT_HEIGHT} />
                    </div>
                    <Skeleton width="80%" height={LINE_HEIGHT} />
                </div>
            </div>
        </div>

        <PostGridSkeleton />
    </div>
);
