/* eslint-disable no-console */
/* eslint-disable prettier/prettier */
import 'server-only';

import type { QueryClient } from '@tanstack/react-query';

import type { Post } from '../model/type';

import { getPostOnServer } from './postApi.server';
import { postQueryKeys } from './queryKeys';

export const prefetchPost = async (queryClient: QueryClient, postId: string): Promise<Post | null | undefined> => {

    const post = await getPostOnServer(postId).catch((error: unknown) => {
        console.error('[Post SSR] request failed', {
            postId,
            errorName: error instanceof Error ? error.name : 'UnknownError',
            errorMessage: error instanceof Error ? error.message : String(error),
        });

        return undefined;
    });

    if (post) {
        queryClient.setQueryData(postQueryKeys.detail(postId), post);
    }

    return post;
};
