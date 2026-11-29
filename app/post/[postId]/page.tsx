import { dehydrate, HydrationBoundary } from '@tanstack/react-query';
import { notFound } from 'next/navigation';

import { postQueryKeys } from '@/entities/post';
import { getPostOnServer } from '@/entities/post/server';
import { createQueryClient } from '@/shared/api';
import { prefetchProfileWithPosts } from '@/widgets/profile/server';

import { DirectPost } from './DirectPost';

type Props = {
    params: Promise<{ postId: string }>;
};

const PostPage = async ({ params }: Props): Promise<React.JSX.Element> => {
    const { postId } = await params;
    const queryClient = createQueryClient();

    const post = await getPostOnServer(postId).catch(() => undefined);

    if (post === null) {
        notFound();
    }

    if (post) {
        queryClient.setQueryData(postQueryKeys.detail(postId), post);

        await prefetchProfileWithPosts(queryClient, post.author.username, post.author.id);
    }

    return (
        <HydrationBoundary state={dehydrate(queryClient)}>
            <DirectPost postId={postId} />
        </HydrationBoundary>
    );
};

export default PostPage;
