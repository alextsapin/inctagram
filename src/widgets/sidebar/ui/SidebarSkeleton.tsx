import { navigationGroups } from '@/shared/config/navigation';
import { Skeleton } from '@/shared/ui/skeleton';

import css from './sidebar.module.scss';

const ICON_SIZE = 24;
const LABEL_WIDTH = 100;
const LABEL_HEIGHT = 16;

const SidebarItemSkeleton = (): React.JSX.Element => (
    <div className={css.item}>
        <span className={css.icon}>
            <Skeleton width={ICON_SIZE} height={ICON_SIZE} />
        </span>
        <span className={css['label-skeleton']}>
            <Skeleton width={LABEL_WIDTH} height={LABEL_HEIGHT} />
        </span>
    </div>
);

export const SidebarSkeleton = (): React.JSX.Element => (
    <div className={css.sidebar} role="status" aria-label="Loading navigation">
        <div className={css.list}>
            {navigationGroups.primary.map(id => (
                <SidebarItemSkeleton key={id} />
            ))}
        </div>

        <div className={css.list}>
            {navigationGroups.secondary.map(id => (
                <SidebarItemSkeleton key={id} />
            ))}
        </div>

        <SidebarItemSkeleton />
    </div>
);
