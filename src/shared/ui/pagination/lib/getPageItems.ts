/* eslint-disable no-magic-numbers */
export type PageItem = number | 'left-dots' | 'right-dots';

export const getPageItems = (page: number, pagesCount: number): PageItem[] => {
    if (pagesCount <= 0) return [];

    const currentPage = Math.min(Math.max(page, 1), pagesCount);

    // Если страниц не больше семи, отображаем все.

    if (pagesCount <= 7) {
        return Array.from({ length: pagesCount }, (_, index) => index + 1);
    }

    // Начало списка.
    if (currentPage <= 4) {
        return [1, 2, 3, 4, 5, 'right-dots', pagesCount];
    }

    // Конец списка.
    if (currentPage >= pagesCount - 3) {
        return [
            1,
            'left-dots',
            pagesCount - 4,
            pagesCount - 3,
            pagesCount - 2,
            pagesCount - 1,
            pagesCount,
        ];
    }

    // Середина списка.
    return [
        1,
        'left-dots',
        currentPage - 1,
        currentPage,
        currentPage + 1,
        'right-dots',
        pagesCount,
    ];
};
