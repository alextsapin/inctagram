'use client';

import type { ReactNode } from 'react';

import { InfinitePostGrid } from '@/entities/post';
import { useProfile } from '@/entities/profile';
import { ProfileHeader } from '@/widgets/profile-header';
import { ProfileSkeleton, type ProfileSkeletonVariant } from '@/widgets/profile-skeleton';

import css from './profile.module.scss';

type ProfileProps = {
    username: string;
    variant: ProfileSkeletonVariant;
    // isVerified?: boolean;
    actions?: ReactNode;
};

export const Profile = ({
    username,
    variant,
    // isVerified,
    actions,
}: ProfileProps): React.JSX.Element | null => {
    const {
        data: profile,
        isPending,
        isError,
        isNotFound,
        refetch,
    } = useProfile(username);

    const formatNumber = (value: number): string =>
        value.toLocaleString('en-US').replace(/,/g, ' ');

    // «Такого профиля нет»: username не существует. Показываем целиком отдельное
    // состояние, а не шапку с ошибкой и сетку постов рядом — два независимых запроса
    // (профиль + посты) не должны показывать противоречивые состояния одновременно.
    if (isNotFound) {
        return (
            <div className={css['not-found']} role="alert">
                <h2 className={css['not-found-title']}>Profile not found</h2>
                <p className={css['not-found-text']}>
                    User &quot;{username}&quot; doesn&apos;t exist.
                </p>
            </div>
        );
    }

    // Первичная загрузка профиля: скелетон шапки и сетки постов
    if (isPending) {
        return <ProfileSkeleton variant={variant} />;
    }

    // Ошибка запроса профиля (не «профиль не найден»): явное сообщение + Retry.
    // Посты в этом случае не показываем, чтобы не смешивать две ошибки.
    if (isError) {
        return (
            <div className={css.error} role="alert">
                Failed to load profile.
                <button
                    type="button"
                    className={css['error-retry']}
                    onClick={() => {
                        refetch();
                    }}
                >
                    Retry
                </button>
            </div>
        );
    }

    if (!profile) {
        // Теоретически недостижимо после isPending/isError/isNotFound: useQuery
        // в этом случае вернул бы data. Оставлено для типизации (profile: Profile).
        return null;
    }

    const isBusiness = profile.accountType === 'BUSINESS';
    // Аватар с сервера; локальная картинка — только fallback.
    const avatar = profile.avatar ?? '/profile/avatar.png';

    return (
        <>
            <ProfileHeader
                username={profile.username}
                avatarUrl={avatar}
                isVerified={isBusiness}
                actions={actions}
                stats={
                    <>
                        {/* Following: subscriptions — заглушка бэкенда (только сам
                                пользователь), поэтому реального числа подписок нет. */}
                        <div className={css.stat}>
                            <span className={css['stat-value']}>—</span>
                            <span className={css['stat-label']}>Following</span>
                        </div>
                        <div className={css.stat}>
                            <span className={css['stat-value']}>
                                {formatNumber(profile.followers)}
                            </span>
                            <span className={css['stat-label']}>Followers</span>
                        </div>
                        <div className={css.stat}>
                            <span className={css['stat-value']}>
                                {formatNumber(profile.publications)}
                            </span>
                            <span className={css['stat-label']}>Publications</span>
                        </div>
                    </>
                }
                description={profile.description}
            />

            <InfinitePostGrid userId={profile.uid} />
        </>
    );
};
