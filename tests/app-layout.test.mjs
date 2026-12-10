import assert from 'node:assert/strict';
import { test } from 'node:test';

import { AxiosError } from 'axios';

import { getSessionState } from '../src/entities/session/model/getSessionState.ts';
import { getRouteMode } from '../src/shared/config/getRouteMode.ts';
import {
    getNavigationHref,
    getProfileHref,
    isNavigationActive,
    isOwnProfile,
    navigationGroups,
} from '../src/shared/config/navigation/index.ts';
import { getAppLayoutMode } from '../src/widgets/app-layout/model/getAppLayoutMode.ts';

const routesByMode = {
    public: [
        '/profile',
        '/privacy-policy',
        '/terms-of-service/',
        '/post/1/edit',
        '/post/1/likes',
    ],
    session: [
        '/',
        '/profile/alex',
        '/post/1',
        '/feed',
        '/profile/settings',
        '/create',
        '/messenger',
        '/search',
        '/statistics',
        '/favorites',
        '/admin-notes',
        '/authentication',
    ],
    admin: ['/admin/users', '/admin/statistics', '/admin/payments', '/admin/posts'],
    auth: [
        '/sign-in/',
        '/sign-up',
        '/forgot-password',
        '/password-recovery',
        '/auth/registration-confirmation',
        '/auth/new-password',
        '/auth/oauth/success',
        '/auth/oauth/failure',
        '/admin/sign-in',
    ],
};

Object.entries(routesByMode).forEach(([mode, paths]) => {
    test(`layout classifies ${mode} routes`, () => {
        paths.forEach(path => assert.equal(getRouteMode(path), mode, path));
    });
});

const user = { userId: '1', username: 'alex', email: 'alex@example.com' };

test('session distinguishes initial loading, authentication and a guest', () => {
    assert.deepEqual(
        getSessionState({ status: 'pending', data: undefined, error: null }),
        {
            status: 'pending',
            user: undefined,
        },
    );
    assert.deepEqual(getSessionState({ status: 'success', data: user, error: null }), {
        status: 'authenticated',
        user,
    });
    assert.deepEqual(
        getSessionState({ status: 'success', data: undefined, error: null }),
        {
            status: 'guest',
            user: undefined,
        },
    );
});

test('a 401 rejects both a missing and a cached session', () => {
    const error = new AxiosError('Unauthorized', undefined, undefined, undefined, {
        status: 401,
    });

    [undefined, user].forEach(data => {
        assert.deepEqual(getSessionState({ status: 'error', data, error }), {
            status: 'unauthorized',
            user: undefined,
        });
    });
});

test('temporary network and server errors retain the cached user when available', () => {
    const networkError = new AxiosError('Network Error', AxiosError.ERR_NETWORK);
    const serverError = new AxiosError('Server Error', undefined, undefined, undefined, {
        status: 503,
    });

    [networkError, serverError].forEach(error => {
        [undefined, user].forEach(data => {
            assert.deepEqual(getSessionState({ status: 'error', data, error }), {
                status: 'api-error',
                user: data,
                error,
            });
        });
    });
});

test('the app layout reserves navigation only on session routes with a pending or usable session', () => {
    const error = new Error('Offline');
    const layouts = [
        [{ status: 'pending', user: undefined }, 'private'],
        [{ status: 'authenticated', user }, 'private'],
        [{ status: 'guest', user: undefined }, 'public'],
        [{ status: 'unauthorized', user: undefined }, 'public'],
        [{ status: 'api-error', user, error }, 'private'],
        [{ status: 'api-error', user: undefined, error }, 'public'],
    ];

    layouts.forEach(([session, expected]) => {
        assert.equal(getAppLayoutMode('session', session), expected);
        assert.equal(getAppLayoutMode('public', session), 'public');
        assert.equal(getAppLayoutMode('admin', session), 'public');
        assert.equal(getAppLayoutMode('auth', session), 'auth');
    });
});

test('My Profile resolves directly to the encoded profile and matches its settings', () => {
    const href = getProfileHref('Éva + test');

    assert.equal(href, '/profile/%C3%89va%20%2B%20test');
    assert.equal(getNavigationHref('profile', href), href);
    assert.equal(getNavigationHref('feed', href), '/feed');
    assert.equal(isOwnProfile('/profile/%C3%A9va%20%2B%20TEST/', href), true);
    assert.equal(isOwnProfile('/profile/settings', href), false);
    assert.equal(isNavigationActive('profile', '/profile/settings', href, false), true);
    assert.equal(
        isNavigationActive('profile', '/profile/someone-else', href, false),
        false,
    );
});

test('active navigation matches route boundaries and gives priority to a pending profile link', () => {
    const href = getProfileHref('alex');
    const items = [...navigationGroups.primary, ...navigationGroups.secondary];
    const active = (pathname, pending = false) =>
        items.filter(id => isNavigationActive(id, pathname, href, pending));

    assert.deepEqual(active('/feed'), ['feed']);
    assert.deepEqual(active('/messenger/thread'), ['messenger']);
    assert.deepEqual(active('/feed-back'), []);
    assert.deepEqual(active('/profile/ALEX'), ['profile']);
    assert.deepEqual(active('/favorites/'), ['favorites']);
    assert.deepEqual(active('/feed', true), ['profile']);
});
