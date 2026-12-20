'use client';

import { useRouter } from 'next/navigation';

import { usePost } from '@/entities/post';
import { useSession } from '@/entities/session';
import { Alert } from '@/shared/ui/alert';
import { Modal } from '@/shared/ui/modal';
import { PostViewer, PostViewerSkeleton } from '@/widgets/post-viewer';

type Props = {
    postId: string;
    isModal?: boolean;
};
// Ширина окна поста из макета
const POST_MODAL_WIDTH = 972;

export const Post = ({ postId, isModal }: Props): React.JSX.Element => {
    const router = useRouter();
    const { data: post, isLoading, isError, error } = usePost(postId);
    const { user, status } = useSession();
    const isOwnPost = Boolean(user && post && user.userId === post.author.id);

    const handleClose = (): void => {
        if (isModal) {
            const searchParams = new URLSearchParams(window.location.search);
            const fromEdit = searchParams.get('fromEdit') === '1';

            if (!fromEdit) {
                router.back();

                return;
            }
        }

        if (post?.author.username) {
            router.replace(`/profile/${post.author.username}`);

            return;
        }

        router.replace(user ? '/feed' : '/');
    };

    if (isLoading) {
        return (
            <Modal
                open
                onClose={handleClose}
                width={POST_MODAL_WIDTH}
                closeOutside
                centerOnContent
            >
                <PostViewerSkeleton />
            </Modal>
        );
    }

    if (isError || !post) {
        return (
            <Alert
                global
                open
                onClose={handleClose}
                type="error"
                message={error?.message || 'Failed to load the post'}
            />
        );
    }

    const handleEdit = (): void => {
        router.push(`/post/${postId}/edit`);
    };

    const handleDeleted = (): void => {
        if (isModal) {
            router.back();
        } else {
            const profilePath = user?.username ? `/profile/${user.username}` : '/';

            router.replace(profilePath);
        }
    };

    const handleLikesClick = (): void => {
        router.push(`/post/${postId}/likes`);
    };

    const viewer = (
        <PostViewer
            post={post}
            onEdit={handleEdit}
            onDeleted={handleDeleted}
            onLikesClick={handleLikesClick}
            isAuthed={Boolean(user)}
            isOwnPost={isOwnPost}
            isAuthPending={status === 'pending'}
        />
    );

    return (
        <Modal
            open
            onClose={handleClose}
            width={POST_MODAL_WIDTH}
            closeOutside
            centerOnContent
        >
            {viewer}
        </Modal>
    );
};
