'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';

import { useSelectedLayoutSegments } from 'next/navigation';

import { useSession } from '@/entities/session';
import { LogoutDialog } from '@/features/log-out';
import { getRouteMode } from '@/shared/config/getRouteMode';
import { getProfileHref, isOwnProfile } from '@/shared/config/navigation';
import { Container } from '@/shared/ui/container';
import {
    BottomNavigation,
    BottomNavigationSkeleton,
    MobileNavigationMenu,
} from '@/widgets/bottom-navigation';
import { Header } from '@/widgets/header';
import { Sidebar, SidebarSkeleton } from '@/widgets/sidebar';

import { getAppLayoutMode } from '../model/getAppLayoutMode';

import css from './app-layout.module.scss';
import { ProfilePendingSkeleton } from './ProfilePendingSkeleton';

export const AppLayout = ({ children }: { children: ReactNode }): React.JSX.Element => {
    // The children slot keeps the background route when @modal intercepts a link.
    const segments = useSelectedLayoutSegments();
    const pathname = `/${segments?.join('/') ?? ''}`;
    const routeMode = getRouteMode(pathname);
    const session = useSession();
    const { user, status } = session;
    const [sidebarProfilePending, setSidebarProfilePending] = useState(false);
    const [bottomProfilePending, setBottomProfilePending] = useState(false);
    const [logoutOpen, setLogoutOpen] = useState(false);
    const sidebarRef = useRef<HTMLElement>(null);
    const mobileMenuTriggerRef = useRef<HTMLButtonElement>(null);
    const isPending = status === 'pending';
    const mode = getAppLayoutMode(routeMode, session);
    const hasNavigation = mode === 'private';
    const mainClass =
        routeMode === 'session' && pathname !== '/' ? css['page-main'] : css.main;
    const showNavigationSkeleton = hasNavigation && isPending;
    const navigation =
        hasNavigation && user
            ? {
                  pathname,
                  profileHref: getProfileHref(user.username),
                  profilePending: sidebarProfilePending || bottomProfilePending,
              }
            : null;
    const showProfileSkeleton =
        navigation?.profilePending && !isOwnProfile(pathname, navigation.profileHref);
    const canLogout = Boolean(navigation);

    useEffect(() => {
        if (!canLogout) setLogoutOpen(false);
    }, [canLogout]);

    const focusSidebarRoute = useCallback((): void => {
        const sidebar = sidebarRef.current;
        const link =
            sidebar?.querySelector<HTMLAnchorElement>('a[aria-current="page"]') ??
            sidebar?.querySelector('a');

        link?.focus();
    }, []);

    const restoreLogoutFocus = useCallback((): void => {
        const sidebarLogout = sidebarRef.current?.querySelector<HTMLButtonElement>(
            'button[aria-haspopup="dialog"]',
        );

        if (sidebarLogout?.getClientRects().length) {
            sidebarLogout.focus();
        } else {
            mobileMenuTriggerRef.current?.focus();
        }
    }, []);

    const openLogout = (): void => setLogoutOpen(true);

    return (
        <div className={css.shell} data-app-layout={mode}>
            <Header
                pathname={pathname}
                routeMode={routeMode}
                isAuthenticated={Boolean(user)}
                isPending={isPending}
                mobileActions={
                    navigation && (
                        <MobileNavigationMenu
                            {...navigation}
                            triggerRef={mobileMenuTriggerRef}
                            onLogout={openLogout}
                            onFocusSidebar={focusSidebarRoute}
                        />
                    )
                }
            />
            <Container className={css.body} mobilePadding={false}>
                {showNavigationSkeleton && <SidebarSkeleton />}
                {navigation && (
                    <Sidebar
                        {...navigation}
                        ref={sidebarRef}
                        onProfilePendingChange={setSidebarProfilePending}
                        onLogout={openLogout}
                    />
                )}
                <main className={mainClass}>
                    {children}
                    {showProfileSkeleton && <ProfilePendingSkeleton />}
                </main>
            </Container>
            {showNavigationSkeleton && <BottomNavigationSkeleton />}
            {navigation && (
                <BottomNavigation
                    {...navigation}
                    onProfilePendingChange={setBottomProfilePending}
                />
            )}
            {canLogout && user && (
                <LogoutDialog
                    userEmail={user.email ?? user.username}
                    open={logoutOpen}
                    onClose={() => setLogoutOpen(false)}
                    onAfterClose={restoreLogoutFocus}
                />
            )}
        </div>
    );
};
