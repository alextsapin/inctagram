import 'server-only';

import type { QueryClient } from '@tanstack/react-query';

import type { Post } from '../model/type';

import { getPostOnServer } from './postApi.server';
import { postQueryKeys } from './queryKeys';

export const prefetchPost = async (
    queryClient: QueryClient,
    postId: string,
): Promise<Post | null | undefined> => {
    const post = await getPostOnServer(postId).catch(() => undefined);

    if (post) {
        queryClient.setQueryData(postQueryKeys.detail(postId), post);
    }

    return post;
};
