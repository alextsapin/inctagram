'use client';

import { useState } from 'react';

import { useRouter } from 'next/navigation';

import { usePostFeed } from '@/entities/post';
import { DeletePostModal } from '@/features/delete-post';
import { PostFeed } from '@/widgets/post-feed';

import s from './feed-page.module.scss';

export const FeedPage = (): React.JSX.Element => {
    const { data: posts } = usePostFeed();
    const [postIdToDelete, setPostIdToDelete] = useState<string | null>(null);
    const router = useRouter();

    return (
        <section className={s['feed-container']}>
            {posts?.map(p => (
                <PostFeed
                    post={p}
                    key={p.id}
                    onDeleteClick={() => setPostIdToDelete(p.id)}
                    onEditClick={() => router.push(`/post/${p.id}/edit`)}
                    onLikesClick={() => router.push(`/post/${p.id}/likes`)}
                />
            ))}

            {postIdToDelete && (
                <DeletePostModal
                    postId={postIdToDelete}
                    isOpen
                    onClose={() => setPostIdToDelete(null)}
                    onDeleted={() => setPostIdToDelete(null)}
                />
            )}
        </section>
    );
};
