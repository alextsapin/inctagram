'use client';

import { createPortal } from 'react-dom';

import { ProfileSkeleton } from '@/widgets/profile-skeleton';

import css from './sidebar.module.scss';

// Скелетон профиля поверх старой страницы, пока идёт переход в профиль по ссылке
// My Profile. Профиль собирается на сервере, и до его ответа Next держит на экране
// старую страницу.
// Ставим скелетон туда, где у текущей страницы начинается <main>: справа от сайдбара
// и под шапкой (на узком экране под сайдбаром). Там же потом появится профиль.
// scrollY прибавляем, потому что после перехода страница прокрутится наверх.
// Через портал в body: сайдбар прилипает при прокрутке (position: sticky), и всё,
// что внутри него, рисуется под контентом страницы даже с большим z-index.
// Показывается только в браузере (после клика), поэтому document уже есть
export const ProfilePendingSkeleton = (): React.JSX.Element => {
    const main = document.querySelector('main')?.getBoundingClientRect();
    const position = main
        ? { top: main.top + window.scrollY, left: main.left }
        : undefined;

    return createPortal(
        <div
            className={`${css['profile-pending']} ${css['appear-delayed']}`}
            style={position}
        >
            <ProfileSkeleton />
        </div>,
        document.body,
    );
};
