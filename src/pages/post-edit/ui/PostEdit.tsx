'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';

import { useRouter } from 'next/navigation';

import { usePost } from '@/entities/post';
import { useSession } from '@/entities/session';
import { Alert } from '@/shared/ui/alert';
import { Confirmation } from '@/shared/ui/confirmation';
import { Modal } from '@/shared/ui/modal';
import { PostEdit, PostEditSkeleton } from '@/widgets/post-editor';

import s from './post-edit.module.scss';

type Props = {
    postId: string;
    isModal?: boolean;
};

const EDIT_POST_MODAL_WIDTH = 972;
const CLOSE_MODAL_WIDTH = 432;

const renderDirectEditor = (
    content: ReactNode,
    onBack: () => void,
): React.JSX.Element => (
    <div className={s.page}>
        <div className={s.container}>
            <div className={s.header}>
                <h1 className={s.title}>Edit Post</h1>
                <button type="button" onClick={onBack} className={s['back-btn']}>
                    Back
                </button>
            </div>
            {content}
        </div>
    </div>
);

export const EditPostPage = ({ postId, isModal }: Props): React.JSX.Element | null => {
    const router = useRouter();

    const [isDirty, setIsDirty] = useState(false);

    const [isCloseModalOpen, setIsCloseModalOpen] = useState(false);
    const {
        data: post,
        isLoading: isLoadingPost,
        isError: isErrorPost,
        error: errorPost,
    } = usePost(postId);

    const { user, status } = useSession();
    const isGuest = status === 'guest' || status === 'unauthorized';
    const canEdit = status === 'authenticated' && user.userId === post?.author.id;

    // Единая навигация на страницу просмотра поста.
    const navigateToPost = useCallback((): void => {
        if (isModal) {
            router.back();

            return;
        }

        router.replace(`/post/${postId}?fromEdit=1`);
    }, [isModal, postId, router]);

    // Обработка доступа к странице редактирования.
    useEffect(() => {
        // Ждём определения пользователя.
        if (status === 'pending') return;

        // 1. Гость: редирект независимо от результата загрузки поста.
        if (isGuest) {
            navigateToPost();

            return;
        }

        // 2. Для авторизованного пользователя ждём загрузку поста.
        if (isLoadingPost) return;

        // 3. Если пост загружен, но пользователь не автор — редирект.
        if (status === 'authenticated' && post && !canEdit) {
            navigateToPost();
        }
    }, [post, isLoadingPost, status, canEdit, isGuest, navigateToPost]);

    const renderSkeleton = (): React.JSX.Element =>
        isModal ? (
            <Modal
                noPadding
                title="Edit Post"
                open
                onClose={navigateToPost}
                width={EDIT_POST_MODAL_WIDTH}
                centerOnContent
            >
                <PostEditSkeleton />
            </Modal>
        ) : (
            renderDirectEditor(<PostEditSkeleton />, navigateToPost)
        );

    // Если это гость (401 или просто нет юзера) — уходим сразу. редирект сделает useEffect
    // Нам неважно, упал пост или нет, гость не должен видеть ошибки редактирования.

    // Пока загружается пользователь, показываем Skeleton.
    if (status === 'pending') {
        return renderSkeleton();
    }

    if (isGuest) {
        return null;
    }

    if (isLoadingPost) {
        return renderSkeleton();
    }
    if (status === 'api-error' || isErrorPost || !post) {
        const errorText =
            status === 'api-error'
                ? 'Failed to load user data'
                : errorPost?.message || 'Failed to load post';

        return (
            <Alert
                global
                open
                onClose={navigateToPost}
                type="error"
                message={errorText}
            />
        );
    }

    //  // Блокируем отображение формы для пользователей, которые не могут редактировать пост. (пока срабатывает useEffect)
    if (!canEdit) {
        return null;
    }
    // Единая функция закрытия (выполняется, если нет несохраненных изменений или юзер подтвердил)
    // --- ФУНКЦИИ НАВИГАЦИИ ---
    const handleCloseAttempt = (): void => {
        if (isDirty) {
            setIsCloseModalOpen(true);
        } else {
            navigateToPost();
        }
    };

    // Попытка закрыть модалку редактирования (крестик, клик мимо)
    const handleCloseConfirm = (): void => {
        setIsCloseModalOpen(false);
        navigateToPost();
    };

    return (
        <>
            {isModal ? (
                <Modal
                    noPadding
                    title="Edit Post"
                    open
                    onClose={handleCloseAttempt}
                    width={EDIT_POST_MODAL_WIDTH}
                    closeOutside={false}
                    centerOnContent
                >
                    <PostEdit
                        post={post}
                        onDirtyChange={setIsDirty}
                        onSuccess={navigateToPost}
                    />
                </Modal>
            ) : (
                renderDirectEditor(
                    <PostEdit
                        post={post}
                        onDirtyChange={setIsDirty}
                        onSuccess={navigateToPost}
                    />,
                    handleCloseAttempt,
                )
            )}

            <Confirmation
                title="Close Post"
                open={isCloseModalOpen}
                onClose={() => setIsCloseModalOpen(false)}
                width={CLOSE_MODAL_WIDTH}
                confirmText="Yes"
                cancelText="No"
                onConfirm={handleCloseConfirm}
                onCancel={() => setIsCloseModalOpen(false)}
                text="Do you really want to finish editing? If you close the changes you have made will not be saved"
            />
        </>
    );
};
