'use client';

import type { ReactNode } from 'react';

import { useSelectedLayoutSegments } from 'next/navigation';

import { useSession } from '@/entities/session';
import { getRouteMode } from '@/shared/config/getRouteMode';
import { Container } from '@/shared/ui/container';
import { Header } from '@/widgets/header';
import { Sidebar, SidebarSkeleton } from '@/widgets/sidebar';

import css from './app-layout.module.scss';

export const AppLayout = ({ children }: { children: ReactNode }): React.JSX.Element => {
    // The children slot keeps the background route when @modal intercepts a link.
    const segments = useSelectedLayoutSegments();
    const pathname = `/${segments?.join('/') ?? ''}`;
    const routeMode = getRouteMode(pathname);
    const { user, status } = useSession();
    const isPending = status === 'pending';
    const hasSidebar = routeMode === 'session' && (isPending || Boolean(user));
    const contentMode = hasSidebar ? 'private' : 'public';
    const mode = routeMode === 'auth' ? 'auth' : contentMode;
    const mainClass =
        routeMode === 'session' && pathname !== '/' ? css['page-main'] : css.main;

    return (
        <div className={css.shell} data-app-layout={mode}>
            <Header
                pathname={pathname}
                routeMode={routeMode}
                isAuthenticated={Boolean(user)}
                isPending={isPending}
            />
            <Container className={css.body} mobilePadding={false}>
                {hasSidebar &&
                    (isPending ? (
                        <SidebarSkeleton />
                    ) : (
                        user && <Sidebar pathname={pathname} user={user} />
                    ))}
                <main className={mainClass}>{children}</main>
            </Container>
        </div>
    );
};
