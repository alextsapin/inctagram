import { PostGridSkeleton } from '@/entities/post';
import { Skeleton } from '@/shared/ui/skeleton';

import css from './profile-skeleton.module.scss';

// Размеры как у настоящей шапки профиля (ProfileHeader)
const AVATAR_SIZE = 'clamp(96px, 18vw, 204px)';
const NAME_HEIGHT = 36;
const LINE_HEIGHT = 24;

// Заглушка профиля: шапка (фото, ник, цифры, описание) и сетка постов.
// Показывается, пока идёт переход в свой профиль по ссылке My Profile в сайдбаре,
// и когда профиль не пришёл с сервера и загружается в браузере (Profile).
// Отдельный слайс, а не часть widgets/profile: его подключает и сайдбар, а профиль
// сам подключает сайдбар (через ProfileLayout). Импорт по кругу ломает сборку
export const ProfileSkeleton = (): React.JSX.Element => (
    <div className={css.content} role="status" aria-label="Loading profile">
        <div className={css.skeleton}>
            <Skeleton width={AVATAR_SIZE} height={AVATAR_SIZE} borderRadius="50%" />
            <div className={css['skeleton-content']}>
                <Skeleton width="30%" height={NAME_HEIGHT} />
                <Skeleton width="60%" height={LINE_HEIGHT} />
                <Skeleton width="80%" height={LINE_HEIGHT} />
            </div>
        </div>

        <PostGridSkeleton />
    </div>
);
