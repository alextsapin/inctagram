'use client';

import Link from 'next/link';

import {
    getNavigationHref,
    isNavigationActive,
    navigationGroups,
    navigationItems,
} from '@/shared/config/navigation';
import { LinkPendingSpinner, navigationIcons } from '@/shared/ui/navigation';
import { Skeleton } from '@/shared/ui/skeleton';

import css from './bottom-navigation.module.scss';

type BottomNavigationProps = {
    pathname: string;
    profileHref: string;
    profilePending: boolean;
    onProfilePendingChange: (pending: boolean) => void;
};

const ICON_SIZE = 24;

export const BottomNavigation = ({
    pathname,
    profileHref,
    profilePending,
    onProfilePendingChange,
}: BottomNavigationProps): React.JSX.Element => (
    <nav className={css.bar} aria-label="Main navigation">
        <ul className={css.items}>
            {navigationGroups.primary.map(id => {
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
                            className={css.item}
                            href={getNavigationHref(id, profileHref)}
                            aria-label={navigationItems[id].label}
                            aria-current={isActive ? 'page' : undefined}
                            aria-busy={
                                id === 'profile' && profilePending ? true : undefined
                            }
                        >
                            <span className={css.icon}>
                                <Icon />
                            </span>
                            {id === 'profile' && (
                                <LinkPendingSpinner
                                    className={css['link-pending']}
                                    show={profilePending}
                                    onPendingChange={onProfilePendingChange}
                                />
                            )}
                        </Link>
                    </li>
                );
            })}
        </ul>
    </nav>
);

export const BottomNavigationSkeleton = (): React.JSX.Element => (
    <div className={css.bar} role="status" aria-label="Loading navigation">
        <div className={css.items}>
            {navigationGroups.primary.map(id => (
                <span className={css.item} key={id}>
                    <Skeleton width={ICON_SIZE} height={ICON_SIZE} />
                </span>
            ))}
        </div>
    </div>
);
