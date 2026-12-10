'use client';

import type { ReactNode } from 'react';

import Image from 'next/image';
import Link from 'next/link';

import { Language } from '@/features/change-language';
import type { RouteMode } from '@/shared/config/getRouteMode';
import { Container } from '@/shared/ui/container';
import { Skeleton } from '@/shared/ui/skeleton';
import logo from '@/widgets/header/assets/logo.png';
import css from '@/widgets/header/ui/header.module.scss';

type HeaderProps = {
    pathname: string;
    routeMode: RouteMode;
    isAuthenticated: boolean;
    isPending: boolean;
    mobileActions?: ReactNode;
};

// Иконка колокольчика уведомлений.
const BellIcon = (): React.JSX.Element => (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
            d="M18 8a6 6 0 10-12 0c0 7-3 9-3 9h18s-3-2-3-9"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
        />
        <path
            d="M13.73 21a2 2 0 01-3.46 0"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
        />
    </svg>
);

// Колокольчик с бейджем непрочитанных уведомлений.
const NotificationsBell = (): React.JSX.Element => (
    <span className={css.bell} role="img" aria-label="3 unread notifications">
        <BellIcon />
        <span className={css['bell-badge']}>3</span>
    </span>
);

// Скелетоны действий до определения статуса авторизации.
const AuthActionsSkeleton = (): React.JSX.Element => (
    <div className={css.wrap} role="status" aria-label="Loading">
        <span className={`${css['auth-action']} ${css['link-width']}`}>
            <Skeleton height="100%" borderRadius="inherit" />
        </span>
        <span className={`${css['auth-action']} ${css['button-width']}`}>
            <Skeleton height="100%" borderRadius="inherit" />
        </span>
    </div>
);

export const Header = ({
    pathname,
    routeMode,
    isAuthenticated,
    isPending,
    mobileActions,
}: HeaderProps): React.JSX.Element => {
    const showAuthActions = routeMode !== 'auth' && !isAuthenticated;
    const showNotifications =
        isAuthenticated &&
        (pathname === '/' ||
            pathname === '/feed' ||
            pathname === '/profile' ||
            pathname.startsWith('/profile/'));

    return (
        <header className={css.header}>
            <Container mobilePadding={false}>
                <div className={css.inner}>
                    <Link href="/" className={css.logo}>
                        <Image
                            src={logo}
                            width={180}
                            height={45}
                            priority
                            alt="Inctagram"
                        />
                    </Link>
                    <div className={css['header-actions']}>
                        {showNotifications && <NotificationsBell />}
                        {showAuthActions &&
                            (isPending ? (
                                <AuthActionsSkeleton />
                            ) : (
                                <div className={css.wrap}>
                                    <Link
                                        href="/sign-in/"
                                        className={`${css['auth-action']} ${css.link} ${css['link-width']}`}
                                    >
                                        Sign in
                                    </Link>
                                    <Link
                                        href="/sign-up/"
                                        className={`${css['auth-action']} ${css.button} ${css['button-width']}`}
                                    >
                                        Sign up
                                    </Link>
                                </div>
                            ))}
                        {mobileActions}
                        <Language />
                    </div>
                </div>
            </Container>
        </header>
    );
};
