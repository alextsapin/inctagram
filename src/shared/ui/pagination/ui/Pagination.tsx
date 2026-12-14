/* eslint-disable no-magic-numbers */
import { IconButton } from '../../icon-button';
import { ArrowLeftIcon, ArrowRightIcon } from '../../icons';
import { Select } from '../../select';
import { getPageItems } from '../lib/getPageItems';

import css from './pagination.module.scss';

type PaginationProps = {
    page: number;
    pagesCount: number;
    onPageChange: (page: number) => void;
    pageSize: number;
    pageSizeOptions?: number[];
    onPageSizeChange: (pageSize: number) => void;
};

export const Pagination = ({
    page,
    pagesCount,
    onPageChange,
    pageSize,
    pageSizeOptions = [10, 20, 30, 50, 100],
    onPageSizeChange,
}: PaginationProps): React.JSX.Element | null => {
    const currentPage = Math.min(Math.max(1, Math.floor(page)), Math.max(1, pagesCount));

    const handlePageChange = (newPage: number): void => {
        if (!Number.isInteger(newPage)) return;

        if (newPage < 1 || newPage > pagesCount) return;

        if (newPage === currentPage) return;

        onPageChange(newPage);
    };

    const handlePageSizeChange = (newPageSize: number): void => {
        if (!Number.isInteger(newPageSize) || newPageSize <= 0) {
            return;
        }

        if (!pageSizeOptions.includes(newPageSize)) return;

        if (newPageSize === pageSize) return;

        onPageSizeChange(newPageSize);
    };

    if (pagesCount <= 0) {
        return null;
    }

    const pageItems = getPageItems(currentPage, pagesCount);

    return (
        <div className={css.pagination}>
            <div className={css.pages}>
                <IconButton
                    size={16}
                    className={css.arrow}
                    type="button"
                    onClick={() => handlePageChange(currentPage - 1)}
                    disabled={currentPage <= 1}
                    label="Previous page"
                >
                    <ArrowLeftIcon />
                </IconButton>

                {pageItems.map(item => {
                    if (typeof item !== 'number') {
                        return (
                            <span className={css.dots} key={item} aria-hidden="true">
                                ...
                            </span>
                        );
                    }

                    const isActive = item === currentPage;

                    return (
                        <button
                            className={`${css.page} ${isActive ? css.active : ''}`}
                            key={item}
                            type="button"
                            onClick={() => handlePageChange(item)}
                            aria-current={isActive ? 'page' : undefined}
                        >
                            {item}
                        </button>
                    );
                })}

                <IconButton
                    className={css.arrow}
                    size={16}
                    type="button"
                    onClick={() => handlePageChange(currentPage + 1)}
                    disabled={currentPage >= pagesCount}
                    label="Next page"
                >
                    <ArrowRightIcon />
                </IconButton>
            </div>

            <div className={css['page-size']}>
                <span>Show</span>

                <Select
                    options={pageSizeOptions.map(option => ({
                        value: String(option),
                        label: String(option),
                    }))}
                    value={String(pageSize)}
                    onChange={value => handlePageSizeChange(Number(value))}
                    aria-label="Items per page"
                    className={css.select}
                />

                <span>on page</span>
            </div>
        </div>
    );
};
