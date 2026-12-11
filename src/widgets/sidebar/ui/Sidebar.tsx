'use client';

import type { Ref } from 'react';

import Link from 'next/link';

import { LogoutButton } from '@/features/log-out';
import {
    getNavigationHref,
    isNavigationActive,
    navigationGroups,
    navigationItems,
    type NavigationId,
} from '@/shared/config/navigation';
import { LinkPendingSpinner, navigationIcons } from '@/shared/ui/navigation';

import css from './sidebar.module.scss';

type SidebarProps = {
    pathname: string;
    profileHref: string;
    profilePending: boolean;
    onProfilePendingChange: (pending: boolean) => void;
    onLogout: () => void;
    ref: Ref<HTMLElement>;
};

export const Sidebar = ({
    pathname,
    profileHref,
    profilePending,
    onProfilePendingChange,
    onLogout,
    ref,
}: SidebarProps): React.JSX.Element => {
    const renderItem = (id: NavigationId): React.JSX.Element => {
        const { label } = navigationItems[id];
        const Icon = navigationIcons[id];
        const isActive = isNavigationActive(id, pathname, profileHref, profilePending);

        return (
            <li key={id} className={css.row}>
                <Link
                    href={getNavigationHref(id, profileHref)}
                    className={css.item}
                    aria-current={isActive ? 'page' : undefined}
                    aria-busy={id === 'profile' && profilePending ? true : undefined}
                >
                    <span className={css.icon}>
                        <Icon />
                    </span>
                    <span className={css.label}>{label}</span>
                    {id === 'profile' && (
                        <LinkPendingSpinner
                            className={css['link-pending']}
                            show={profilePending}
                            onPendingChange={onProfilePendingChange}
                        />
                    )}
                </Link>
                <span className={css.tooltip} aria-hidden="true">
                    <span>{label}</span>
                </span>
            </li>
        );
    };

    return (
        <nav ref={ref} className={css.sidebar} aria-label="Main navigation">
            <ul className={css.list}>{navigationGroups.primary.map(renderItem)}</ul>
            <ul className={css.list}>{navigationGroups.secondary.map(renderItem)}</ul>
            <div className={css.row}>
                <LogoutButton className={css.logout} onClick={onLogout} />
                <span className={css.tooltip} aria-hidden="true">
                    <span>Log out</span>
                </span>
            </div>
        </nav>
    );
};
