'use client';

import { usePost } from '@/entities/post';
import { Post } from '@/pages/post';
import { UserProfile } from '@/pages/user-profile';

type Props = {
    postId: string;
};

export const DirectPost = ({ postId }: Props): React.JSX.Element => {
    const { data: post } = usePost(postId);

    return (
        <>
            {post && <UserProfile username={post.author.username} />}
            <Post postId={postId} />
        </>
    );
};
