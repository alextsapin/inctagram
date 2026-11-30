import { dehydrate, HydrationBoundary } from '@tanstack/react-query';
import { notFound } from 'next/navigation';

import { prefetchPost } from '@/entities/post/server';
import { Post } from '@/pages/post';
import { createQueryClient } from '@/shared/api';

type Props = {
    params: Promise<{ postId: string }>;
};

const PostModalPage = async ({ params }: Props): Promise<React.JSX.Element> => {
    const { postId } = await params;
    const queryClient = createQueryClient();

    const post = await prefetchPost(queryClient, postId);

    if (post === null) {
        notFound();
    }

    return (
        <HydrationBoundary state={dehydrate(queryClient)}>
            <Post postId={postId} isModal />
        </HydrationBoundary>
    );
};

export default PostModalPage;
