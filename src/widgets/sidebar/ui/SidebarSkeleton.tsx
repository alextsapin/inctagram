import { Skeleton } from '@/shared/ui/skeleton';

import css from './sidebar.module.scss';

const ICON_SIZE = 24;
const LABEL_WIDTH = 100;
const LABEL_HEIGHT = 16;

const SidebarItemSkeleton = (): React.JSX.Element => (
    <div className={css.item}>
        <Skeleton width={ICON_SIZE} height={ICON_SIZE} />
        <Skeleton width={LABEL_WIDTH} height={LABEL_HEIGHT} />
    </div>
);

export const SidebarSkeleton = (): React.JSX.Element => (
    <div className={css.sidebar} role="status" aria-label="Loading navigation">
        <div className={css.list}>
            <SidebarItemSkeleton />
            <SidebarItemSkeleton />
            <SidebarItemSkeleton />
            <SidebarItemSkeleton />
            <SidebarItemSkeleton />
        </div>

        <div className={css.bottom}>
            <SidebarItemSkeleton />
            <SidebarItemSkeleton />
        </div>

        <SidebarItemSkeleton />
    </div>
);
