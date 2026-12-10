import type { UseQueryResult } from '@tanstack/react-query';
import { isAxiosError } from 'axios';

import type { Me } from './types';

const UNAUTHORIZED = 401;

export type SessionState =
    | { status: 'pending' | 'guest' | 'unauthorized'; user: undefined }
    | { status: 'authenticated'; user: Me }
    | { status: 'api-error'; user: Me | undefined; error: Error };

export const getSessionState = ({
    data,
    error,
    status,
}: Pick<UseQueryResult<Me, Error>, 'data' | 'error' | 'status'>): SessionState => {
    if (status === 'pending') {
        return { status: 'pending', user: undefined };
    }

    if (error) {
        if (isAxiosError(error) && error.response?.status === UNAUTHORIZED) {
            return { status: 'unauthorized', user: undefined };
        }

        return { status: 'api-error', user: data ?? undefined, error };
    }

    return data
        ? { status: 'authenticated', user: data }
        : { status: 'guest', user: undefined };
};
