import assert from 'node:assert/strict';
import { test } from 'node:test';

import { AxiosError } from 'axios';

import { getSessionState } from '../src/entities/session/model/getSessionState.ts';
import { getRouteMode } from '../src/shared/config/getRouteMode.ts';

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
