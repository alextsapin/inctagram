export type RouteMode = 'auth' | 'public' | 'session';

const authRoutes = new Set([
    '/sign-in',
    '/sign-up',
    '/forgot-password',
    '/password-recovery',
]);
const publicRoutes = new Set(['/profile', '/privacy-policy', '/terms-of-service']);

export const getRouteMode = (pathname: string): RouteMode => {
    if (
        authRoutes.has(pathname) ||
        pathname.startsWith('/auth/') ||
        pathname === '/admin/sign-in'
    ) {
        return 'auth';
    }

    if (
        publicRoutes.has(pathname) ||
        pathname.startsWith('/admin/') ||
        /^\/post\/[^/]+\/(edit|likes)$/.test(pathname)
    ) {
        return 'public';
    }

    return 'session';
};
