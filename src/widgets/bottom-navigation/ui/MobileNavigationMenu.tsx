'use client';

import { useEffect, useId, useRef, type RefObject } from 'react';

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
    triggerRef: RefObject<HTMLButtonElement | null>;
    onLogout: () => void;
    onFocusSidebar: () => void;
};

export const MobileNavigationMenu = ({
    pathname,
    profileHref,
    profilePending,
    triggerRef,
    onLogout,
    onFocusSidebar,
}: MobileNavigationMenuProps): React.JSX.Element => {
    const menuId = useId();
    const menuRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const trigger = triggerRef.current;
        const menu = menuRef.current;

        if (!trigger || !menu) return;

        // The existing CSS breakpoint removes the trigger's box at md.
        const observer = new ResizeObserver(() => {
            if (trigger.getClientRects().length || !menu.matches(':popover-open')) return;

            const focused = document.activeElement;

            menu.hidePopover();

            if (
                focused === document.body ||
                focused === trigger ||
                menu.contains(focused)
            ) {
                onFocusSidebar();
            }
        });

        observer.observe(trigger);

        return () => observer.disconnect();
    }, [onFocusSidebar, triggerRef]);

    const handleLogout = (): void => {
        menuRef.current?.hidePopover();
        onLogout();
    };

    return (
        <div className={css['menu-wrapper']}>
            <button
                ref={triggerRef}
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
                                onClick={handleLogout}
                            />
                        </li>
                    </ul>
                </nav>
            </div>
        </div>
    );
};
