import type { ReactNode } from 'react';

import { Sidebar, SidebarSkeleton } from '@/widgets/sidebar';

import css from './profile-layout.module.scss';

type ProfileLayoutProps = {
    children: ReactNode;
    withSidebar?: boolean;
    isSidebarPending?: boolean;
};

export const ProfileLayout = ({
    children,
    withSidebar = false,
    isSidebarPending = false,
}: ProfileLayoutProps): React.JSX.Element => {
    return (
        <div className={css.layout}>
            {isSidebarPending && <SidebarSkeleton />}
            {!isSidebarPending && withSidebar && <Sidebar />}
            <main className={css.main}>{children}</main>
        </div>
    );
};
