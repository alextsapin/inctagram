export const navigationItems = {
    feed: { label: 'Feed', href: '/feed' },
    create: { label: 'Create', href: '/create' },
    profile: { label: 'My Profile', href: '/profile' },
    messenger: { label: 'Messenger', href: '/messenger' },
    search: { label: 'Search', href: '/search' },
    statistics: { label: 'Statistics', href: '/statistics' },
    favorites: { label: 'Favorites', href: '/favorites' },
} as const;

export type NavigationId = keyof typeof navigationItems;

export const navigationGroups = {
    primary: ['feed', 'create', 'profile', 'messenger', 'search'],
    secondary: ['statistics', 'favorites'],
} as const satisfies Record<string, readonly NavigationId[]>;

const profilePath = navigationItems.profile.href;
const profileSettingsPath = `${profilePath}/settings`;

export const getProfileHref = (username: string): string =>
    `${profilePath}/${encodeURIComponent(username)}`;

export const accountSettingsHref = `${profileSettingsPath}?part=account`;
export const paymentCancelReturnHref = `${accountSettingsHref}&paymentReturn=cancel`;

export const isOwnProfile = (pathname: string, profileHref: string): boolean => {
    const path = pathname.replace(/\/+$/, '');

    try {
        return decodeURI(path).toLowerCase() === decodeURI(profileHref).toLowerCase();
    } catch {
        return path.toLowerCase() === profileHref.toLowerCase();
    }
};

export const getNavigationHref = (id: NavigationId, profileHref: string): string =>
    id === 'profile' ? profileHref : navigationItems[id].href;

export const isNavigationActive = (
    id: NavigationId,
    pathname: string,
    profileHref: string,
    profilePending: boolean,
): boolean => {
    if (profilePending) return id === 'profile';

    const path = pathname.replace(/\/+$/, '');

    if (id === 'profile') {
        return path === profileSettingsPath || isOwnProfile(path, profileHref);
    }

    const { href } = navigationItems[id];

    return path === href || path.startsWith(`${href}/`);
};
