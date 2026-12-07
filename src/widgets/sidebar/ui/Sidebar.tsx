'use client';

import { useState } from 'react';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

import { useCurrentUser } from '@/entities/session';
import { LogoutButton } from '@/features/log-out';

import { LinkPendingSpinner } from './LinkPendingSpinner';
import { ProfilePendingSkeleton } from './ProfilePendingSkeleton';
import css from './sidebar.module.scss';

type NavItem = {
    label: string;
    href: string;
    icon: React.JSX.Element;
};

const FeedIcon = (): React.JSX.Element => (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
            d="M3 10.5L12 3l9 7.5"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
        />
        <path
            d="M5 9.5V21h14V9.5"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
        />
    </svg>
);

const CreateIcon = (): React.JSX.Element => (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <rect
            x="3"
            y="3"
            width="18"
            height="18"
            rx="2"
            stroke="currentColor"
            strokeWidth="2"
        />
        <path
            d="M12 8v8M8 12h8"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
        />
    </svg>
);

const ProfileIcon = (): React.JSX.Element => (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle cx="12" cy="8" r="4" stroke="currentColor" strokeWidth="2" />
        <path
            d="M4 21c0-4 3.6-6 8-6s8 2 8 6"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
        />
    </svg>
);

const MessengerIcon = (): React.JSX.Element => (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
            d="M21 11.5a9 9 0 10-3.6 7.2L21 21l-1.1-3.4A9 9 0 0021 11.5z"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
        />
    </svg>
);

const SearchIcon = (): React.JSX.Element => (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="2" />
        <path
            d="M21 21l-4.3-4.3"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
        />
    </svg>
);

const FavoritesIcon = (): React.JSX.Element => (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
            d="M6 3h12a1 1 0 011 1v17l-7-4-7 4V4a1 1 0 011-1z"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinejoin="round"
        />
    </svg>
);

const StatisticsIcon = (): React.JSX.Element => (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
            d="M3 17l6-6 4 4 8-8"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
        />
        <path
            d="M17 7h4v4"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
        />
    </svg>
);

const MY_PROFILE_HREF = '/profile';
const PROFILE_SETTINGS_HREF = '/profile/settings';

const navItems: NavItem[] = [
    { label: 'Feed', href: '/feed', icon: <FeedIcon /> },
    { label: 'Create', href: '/create', icon: <CreateIcon /> },
    { label: 'My Profile', href: MY_PROFILE_HREF, icon: <ProfileIcon /> },
    { label: 'Messenger', href: '/messenger', icon: <MessengerIcon /> },
    { label: 'Search', href: '/search', icon: <SearchIcon /> },
];

const bottomItems: NavItem[] = [
    { label: 'Statistics', href: '/statistics', icon: <StatisticsIcon /> },
    { label: 'Favorites', href: '/favorites', icon: <FavoritesIcon /> },
];

export const Sidebar = (): React.JSX.Element => {
    const pathname = usePathname();
    const { data: currentUser } = useCurrentUser();
    // Идёт переход в свой профиль по ссылке My Profile (сообщает LinkPendingSpinner)
    const [isProfilePending, setIsProfilePending] = useState(false);

    // My Profile ведёт сразу на /profile/<ник>. Через /profile был бы лишний шаг:
    // эта страница сначала показывает «Loading profile…», а потом сама переходит в профиль.
    // Пока пользователь не загрузился, оставляем /profile, она перенаправит сама.
    const getHref = (href: string): string =>
        href === MY_PROFILE_HREF && currentUser
            ? `/profile/${encodeURIComponent(currentUser.username)}`
            : href;

    // Открыт ли свой профиль. Ник сравниваем без учёта регистра, как в UserProfile:
    // бэкенд находит профиль по нику в любом регистре, поэтому /profile/Anna
    // и /profile/anna открывают один и тот же профиль
    const isOwnProfileOpen =
        pathname?.toLowerCase() === getHref(MY_PROFILE_HREF).toLowerCase();

    const isActive = (href: string): boolean => {
        // Пока идёт переход в свой профиль, подсвечен только My Profile. На месте контента
        // уже скелетон профиля, и старый пункт (например, Feed) подсвечивать незачем
        if (isProfilePending) {
            return href === MY_PROFILE_HREF;
        }

        // Настройки профиля тоже относятся к своему профилю: My Profile остаётся подсвеченным
        if (href === MY_PROFILE_HREF && pathname === PROFILE_SETTINGS_HREF) {
            return true;
        }

        if (href === MY_PROFILE_HREF && isOwnProfileOpen) {
            return true;
        }

        const target = getHref(href);

        return pathname === target || Boolean(pathname?.startsWith(`${target}/`));
    };

    // data-sidebar: по нему модальные окна узнают, что слева сайдбар, и встают
    // по центру контента справа от него (app/globals.scss)
    return (
        <nav className={css.sidebar} data-sidebar>
            <ul className={css.list}>
                {navItems.map(item => (
                    <li key={item.label}>
                        <Link
                            href={getHref(item.href)}
                            className={
                                isActive(item.href)
                                    ? `${css.item} ${css['item-active']}`
                                    : css.item
                            }
                            aria-current={isActive(item.href) ? 'page' : undefined}
                        >
                            {item.icon}
                            <span>{item.label}</span>
                            {/* Профиль собирается на сервере: пока ждём ответа, крутим
                                спиннер и показываем скелетон профиля */}
                            {item.href === MY_PROFILE_HREF && (
                                <LinkPendingSpinner
                                    onPendingChange={setIsProfilePending}
                                />
                            )}
                        </Link>
                    </li>
                ))}
            </ul>

            <div className={css.bottom}>
                <ul className={css.list}>
                    {bottomItems.map(item => (
                        <li key={item.label}>
                            <Link
                                href={item.href}
                                className={
                                    isActive(item.href)
                                        ? `${css.item} ${css['item-active']}`
                                        : css.item
                                }
                                aria-current={isActive(item.href) ? 'page' : undefined}
                            >
                                {item.icon}
                                <span>{item.label}</span>
                            </Link>
                        </li>
                    ))}
                </ul>
            </div>
            {currentUser && <LogoutButton userEmail={currentUser.email} />}

            {/* Если уже в своём профиле, скелетон не нужен: он закрыл бы тот же профиль */}
            {isProfilePending && !isOwnProfileOpen && <ProfilePendingSkeleton />}
        </nav>
    );
};
