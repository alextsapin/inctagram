import type { SessionState } from '@/entities/session';
import type { RouteMode } from '@/shared/config/getRouteMode';

type AppLayoutMode = 'auth' | 'private' | 'public';

export const getAppLayoutMode = (
    routeMode: RouteMode,
    { status, user }: SessionState,
): AppLayoutMode => {
    if (routeMode === 'auth') return 'auth';

    return routeMode === 'session' && (status === 'pending' || user)
        ? 'private'
        : 'public';
};
