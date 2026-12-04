'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

import { useCurrentUser } from '@/entities/session';
import { Language } from '@/features/change-language';
import { Skeleton } from '@/shared/ui/skeleton';
import logo from '@/widgets/header/assets/logo.png';
import css from '@/widgets/header/ui/header.module.scss';

const AUTH_LINK_WIDTH = 68;
const AUTH_BUTTON_WIDTH = 96;
const AUTH_BUTTON_HEIGHT = 36;
const AUTH_BUTTON_RADIUS = 2;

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
    <span className={css.bell}>
        <BellIcon />
        <span className={css['bell-badge']}>3</span>
    </span>
);

// Скелетоны действий до определения статуса авторизации.
const AuthActionsSkeleton = (): React.JSX.Element => (
    <div className={css.wrap} role="status" aria-label="Loading">
        <Skeleton
            width={AUTH_LINK_WIDTH}
            height={AUTH_BUTTON_HEIGHT}
            borderRadius={AUTH_BUTTON_RADIUS}
        />
        <Skeleton
            width={AUTH_BUTTON_WIDTH}
            height={AUTH_BUTTON_HEIGHT}
            borderRadius={AUTH_BUTTON_RADIUS}
        />
    </div>
);

export const Header = (): React.JSX.Element => {
    const pathname = usePathname();
    const { data: user, isError, isPending } = useCurrentUser();

    const isAuthPending = isPending;
    const isAuthed = Boolean(user) && !isError;

    // На страницах авторизации кнопки входа не показываем.
    const isAuthPage =
        pathname === '/sign-up' ||
        pathname === '/sign-in' ||
        pathname === '/auth/registration-confirmation';

    const isConfirmEmailPage = pathname === '/auth/registration-confirmation';
    const showAuthLinks = !isAuthPage && !isAuthed && !isAuthPending;

    // На корневом маршруте профиля скрываем логотип и выбор языка.
    const isProfileRoot = pathname === '/profile';
    const showLogo = !isProfileRoot;
    const showLanguage = !isProfileRoot;

    // На остальных страницах профиля действия размещаем справа.
    const isProfileChild = Boolean(pathname?.startsWith('/profile')) && !isProfileRoot;
    const showProfileActions = isProfileChild;
    const showNotifications = isProfileChild && isAuthed;

    return (
        <header className={css.header}>
            <div
                className={`container ${css.inner} ${
                    showNotifications || showProfileActions
                        ? css['inner-notifications']
                        : ''
                } ${isConfirmEmailPage ? css['inner-confirm-email'] : ''}`}
            >
                {showLogo && (
                    <Link href="/" className={css.logo}>
                        <Image
                            src={logo}
                            width={180}
                            height={45}
                            priority
                            alt="Inctagram"
                        />
                    </Link>
                )}

                {showProfileActions && showNotifications && (
                    <div className={css['header-actions']}>
                        <NotificationsBell />
                        <div className={css.language}>
                            <Language />
                        </div>
                    </div>
                )}

                {showProfileActions && !showNotifications && !isAuthPending && (
                    <div className={css['header-actions']}>
                        <div className={css.language}>
                            <Language />
                        </div>
                        <div className={css.wrap}>
                            <Link href="/sign-in/" className={css.link}>
                                Sign in
                            </Link>
                            <Link href="/sign-up/" className={css.button}>
                                Sign up
                            </Link>
                        </div>
                    </div>
                )}

                {showProfileActions && !showNotifications && isAuthPending && (
                    <div className={css['header-actions']}>
                        <div className={css.language}>
                            <Language />
                        </div>
                        <AuthActionsSkeleton />
                    </div>
                )}

                {!showProfileActions && showLanguage && (
                    <div className={css.language}>
                        <Language />
                    </div>
                )}

                {!showProfileActions && !isAuthPage && isAuthPending && (
                    <AuthActionsSkeleton />
                )}

                {showAuthLinks && !showProfileActions && (
                    <div className={css.wrap}>
                        <Link href="/sign-in/" className={css.link}>
                            Sign in
                        </Link>
                        <Link href="/sign-up/" className={css.button}>
                            Sign up
                        </Link>
                    </div>
                )}
            </div>
        </header>
    );
};
