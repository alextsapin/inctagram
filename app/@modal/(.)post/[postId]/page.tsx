import { dehydrate, HydrationBoundary } from '@tanstack/react-query';
import { notFound } from 'next/navigation';

import { postQueryKeys } from '@/entities/post';
import { getPostOnServer } from '@/entities/post/server';
import { Post } from '@/pages/post';
import { createQueryClient } from '@/shared/api';

type Props = {
    params: Promise<{ postId: string }>;
};

const PostModalPage = async ({ params }: Props): Promise<React.JSX.Element> => {
    const { postId } = await params;
    const queryClient = createQueryClient();

    const post = await getPostOnServer(postId).catch(() => undefined);

    if (post === null) {
        notFound();
    }

    if (post) {
        queryClient.setQueryData(postQueryKeys.detail(postId), post);
    }

    return (
        <HydrationBoundary state={dehydrate(queryClient)}>
            <Post postId={postId} isModal />
        </HydrationBoundary>
    );
};

export default PostModalPage;
