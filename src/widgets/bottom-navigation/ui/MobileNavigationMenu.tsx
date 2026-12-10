'use client';

import { useId, useRef } from 'react';

import Link from 'next/link';

import { LogoutButton } from '@/features/log-out';
import {
    isNavigationActive,
    navigationGroups,
    navigationItems,
} from '@/shared/config/navigation';
import { IconMore } from '@/shared/ui/icons';
import { navigationIcons } from '@/shared/ui/navigation';

import css from './bottom-navigation.module.scss';

type MobileNavigationMenuProps = {
    pathname: string;
    profileHref: string;
    profilePending: boolean;
    userEmail: string;
};

export const MobileNavigationMenu = ({
    pathname,
    profileHref,
    profilePending,
    userEmail,
}: MobileNavigationMenuProps): React.JSX.Element => {
    const menuId = useId();
    const menuRef = useRef<HTMLDivElement>(null);

    return (
        <div className={css['menu-wrapper']}>
            <button
                className={css['menu-trigger']}
                aria-label="More navigation"
                type="button"
                popoverTarget={menuId}
            >
                <IconMore width={24} height={24} aria-hidden="true" />
            </button>
            <div className={css.menu} id={menuId} popover="auto" ref={menuRef}>
                <nav aria-label="More navigation">
                    <ul className={css['menu-list']}>
                        {navigationGroups.secondary.map(id => {
                            const { href, label } = navigationItems[id];
                            const Icon = navigationIcons[id];
                            const isActive = isNavigationActive(
                                id,
                                pathname,
                                profileHref,
                                profilePending,
                            );

                            return (
                                <li key={id}>
                                    <Link
                                        className={css['menu-item']}
                                        href={href}
                                        aria-current={isActive ? 'page' : undefined}
                                        onNavigate={() => menuRef.current?.hidePopover()}
                                    >
                                        <Icon />
                                        {label}
                                    </Link>
                                </li>
                            );
                        })}
                        <li>
                            <LogoutButton
                                className={css['menu-logout']}
                                userEmail={userEmail}
                            />
                        </li>
                    </ul>
                </nav>
            </div>
        </div>
    );
};
