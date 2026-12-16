'use client';

import { useEffect, useState } from 'react';

import { useMyPayments } from '@/entities/payment';
import { ErrorState } from '@/shared/ui/error-state';
import { Pagination } from '@/shared/ui/pagination';
import { Table } from '@/shared/ui/table';

import { paymentColumns } from './lib/paymentColumns';
import css from './my-payments.module.scss';

const DEFAULT_PAGE = 1;
const DEFAULT_PAGE_SIZE = 10;

// eslint-disable-next-line no-magic-numbers
const PAGE_SIZE_OPTIONS = [10, 20, 30, 50, 100];

export const MyPayments = (): React.JSX.Element => {
    const [page, setPage] = useState(DEFAULT_PAGE);
    const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);

    const { data, isLoading, isError, refetch, isFetching, isPlaceholderData } =
        useMyPayments(page, pageSize);

    useEffect(() => {
        if (!data || isLoading || isPlaceholderData) {
            return;
        }

        if (data.pagesCount === 0) {
            if (page !== DEFAULT_PAGE) {
                setPage(DEFAULT_PAGE);
            }

            return;
        }

        if (page > data.pagesCount) {
            setPage(data.pagesCount);
        }
    }, [data, isLoading, isPlaceholderData, page]);

    // Ошибка загрузки истории платежей.
    if (isError) {
        return (
            <ErrorState
                title="Failed to load payment history"
                description="Check your internet connection or try again later."
                onRetry={() => refetch()}
                isLoading={isFetching}
            />
        );
    }

    const payments = data?.items ?? [];

    // Пустая история платежей.
    return (
        <div className={css.wrapper}>
            <Table
                columns={paymentColumns}
                rows={payments}
                getRowKey={payment => payment.id}
                isLoading={isLoading}
                emptyText="No payment history"
            />

            {!isLoading && payments.length > 0 && (
                <Pagination
                    page={page}
                    pagesCount={data?.pagesCount ?? 0}
                    onPageChange={setPage}
                    pageSize={pageSize}
                    pageSizeOptions={PAGE_SIZE_OPTIONS}
                    onPageSizeChange={size => {
                        setPageSize(size);
                        setPage(DEFAULT_PAGE);
                    }}
                />
            )}
        </div>
    );
};
