'use client';

import { createPortal } from 'react-dom';

import { ProfileSkeleton } from '@/widgets/profile-skeleton';

import css from './sidebar.module.scss';

// Скелетон профиля поверх старой страницы, пока идёт переход в профиль по ссылке
// My Profile. Профиль собирается на сервере, и до его ответа Next держит на экране
// старую страницу.
// Ставим скелетон туда, где у текущей страницы начинается <main>: справа от сайдбара
// и под шапкой (на узком экране под сайдбаром). Там же потом появится профиль.
// Если начало <main> ушло выше экрана, после перехода Next прокрутит страницу наверх,
// и профиль встанет сразу под шапкой: туда и ставим скелетон (прибавляем scrollY).
// Если начало <main> ещё на экране (страница прокручена меньше высоты шапки), Next
// её не прокручивает, и профиль встанет там же, где сейчас <main>.
// Через портал в body: сайдбар прилипает при прокрутке (position: sticky), и всё,
// что внутри него, рисуется под контентом страницы даже с большим z-index.
// Показывается только в браузере (после клика), поэтому document уже есть
export const ProfilePendingSkeleton = (): React.JSX.Element | null => {
    const main = document.querySelector('main');

    if (!main) return null;

    const { top, left, width } = main.getBoundingClientRect();
    const position = {
        top: top >= 0 ? top : top + window.scrollY,
        left,
        width,
        paddingBlock: getComputedStyle(main).getPropertyValue(
            '--app-layout-page-spacing',
        ),
    };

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
