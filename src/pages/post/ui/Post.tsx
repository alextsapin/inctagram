'use client';

import { useRouter } from 'next/navigation';

import { usePost } from '@/entities/post';
import { useCurrentUser } from '@/entities/session';
import { Alert } from '@/shared/ui/alert';
import { Modal } from '@/shared/ui/modal';
import { PostViewer, PostViewerSkeleton } from '@/widgets/post-viewer';

import css from './post.module.scss';

type Props = {
    postId: string;
    isModal?: boolean;
};
// Ширина окна поста из макета
const POST_MODAL_WIDTH = 972;

export const Post = ({ postId, isModal }: Props): React.JSX.Element => {
    const router = useRouter();
    const { data: post, isLoading, isError, error } = usePost(postId);
    const {
        data: currentUser,
        isError: isErrorUser,
        isPending: isAuthPending,
    } = useCurrentUser();
    const isAuthed = Boolean(currentUser) && !isErrorUser;
    const isOwnPost = Boolean(
        currentUser && post && currentUser.userId === post.author.id,
    );
    // Сайдбар на странице под окном есть у вошедшего пользователя, а пока вход
    // проверяется, на его месте скелетон. Тогда окно встаёт по центру контента
    // справа от сайдбара, над колонкой профиля, как в макете
    const modalClass = isAuthed || isAuthPending ? css['with-sidebar'] : undefined;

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

        router.replace(isAuthed ? '/feed' : '/');
    };

    if (isLoading) {
        return (
            <Modal
                open
                onClose={handleClose}
                width={POST_MODAL_WIDTH}
                closeOutside
                className={modalClass}
            >
                <PostViewerSkeleton />
            </Modal>
        );
    }

    if (isError || !post) {
        return (
            <Alert
                open
                onClose={handleClose}
                type="error"
                message={error?.message || 'Не удалось загрузить пост'}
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
            const profilePath = currentUser?.username
                ? `/profile/${currentUser.username}`
                : '/';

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
            isAuthed={isAuthed}
            isOwnPost={isOwnPost}
            isAuthPending={isAuthPending}
        />
    );

    return (
        <Modal
            open
            onClose={handleClose}
            width={POST_MODAL_WIDTH}
            closeOutside
            className={modalClass}
        >
            {viewer}
        </Modal>
    );
};
