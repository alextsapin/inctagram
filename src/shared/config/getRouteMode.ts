export type RouteMode = 'admin' | 'auth' | 'public' | 'session';

const authRoutes = new Set([
    '/sign-in',
    '/sign-up',
    '/forgot-password',
    '/password-recovery',
    '/admin/sign-in',
]);
const publicRoutes = new Set(['/profile', '/privacy-policy', '/terms-of-service']);

export const getRouteMode = (pathname: string): RouteMode => {
    const path = pathname.replace(/\/+$/, '') || '/';

    if (authRoutes.has(path) || path === '/auth' || path.startsWith('/auth/')) {
        return 'auth';
    }

    if (path === '/admin' || path.startsWith('/admin/')) {
        return 'admin';
    }

    if (publicRoutes.has(path) || /^\/post\/[^/]+\/(edit|likes)$/.test(path)) {
        return 'public';
    }

    return 'session';
};
