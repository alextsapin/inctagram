'use client';

import type { ReactNode } from 'react';

import { isAxiosError } from 'axios';
import { useSelectedLayoutSegments } from 'next/navigation';

import { useCurrentUser } from '@/entities/session';
import { Container } from '@/shared/ui/container';
import { Header } from '@/widgets/header';
import { Sidebar, SidebarSkeleton } from '@/widgets/sidebar';

import { getRouteMode } from '../model/getRouteMode';

import css from './app-layout.module.scss';

const UNAUTHORIZED = 401;

export const AppLayout = ({ children }: { children: ReactNode }): React.JSX.Element => {
    // The children slot keeps the background route when @modal intercepts a link.
    const segments = useSelectedLayoutSegments();
    const pathname = `/${segments?.join('/') ?? ''}`;
    const routeMode = getRouteMode(pathname);
    const { data: user, error, isPending } = useCurrentUser();
    const isUnauthorized = isAxiosError(error) && error.response?.status === UNAUTHORIZED;
    const isAuthenticated = Boolean(user) && !isUnauthorized;
    const hasSidebar = routeMode === 'session' && (isPending || isAuthenticated);
    const sessionMode = hasSidebar ? 'private' : 'public';
    const mode = routeMode === 'session' ? sessionMode : routeMode;
    const mainClass =
        routeMode === 'session' && pathname !== '/' ? css['page-main'] : css.main;

    return (
        <div className={css.shell} data-app-layout={mode}>
            <Header
                pathname={pathname}
                isAuthenticated={isAuthenticated}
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
