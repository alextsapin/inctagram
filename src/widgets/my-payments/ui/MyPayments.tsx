'use client';

import { useEffect, useState } from 'react';

import { useMyPayments, useReceipts, type Payment } from '@/entities/payment';
import { Alert } from '@/shared/ui/alert';
import { Button } from '@/shared/ui/button';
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

    const receipts = useReceipts(page, pageSize);
    const [dismissedErrorAt, setDismissedErrorAt] = useState<number | null>(null);
    const {
        data,
        errorUpdatedAt,
        isFetching,
        isLoading,
        isLoadingError,
        isPlaceholderData,
        isRefetchError,
        refetch,
    } = useMyPayments(page, pageSize);

    useEffect(() => {
        if (
            data &&
            data.rawCount === 0 &&
            page > DEFAULT_PAGE &&
            !isFetching &&
            !isPlaceholderData
        )
            setPage(page - 1);
    }, [data, page, isFetching, isPlaceholderData]);

    // При повторной попытке без данных запрос снова переходит в состояние загрузки.
    if (isLoadingError || (isLoading && errorUpdatedAt > 0)) {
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
    const rawCount = data?.rawCount ?? 0;
    const omitted = data?.omitted ?? 0;
    const showPagination = !isLoading && (rawCount > 0 || payments.length > 0);

    return (
        <div className={css.wrapper}>
            <Alert
                open={isRefetchError && dismissedErrorAt !== errorUpdatedAt}
                onClose={() => setDismissedErrorAt(errorUpdatedAt)}
                type="error"
                message="Could not refresh payment history. Showing previously loaded data."
            />
            {receipts.failed && <p role="alert">Could not open receipt.</p>}
            {omitted > 0 && (
                <p role="status">
                    Some payment records could not be displayed. You can still open other
                    pages.
                </p>
            )}
            <Table
                columns={[
                    ...paymentColumns,
                    {
                        key: 'receipt',
                        title: 'Receipt',
                        render: (payment: Payment) => (
                            <Button
                                variant="text"
                                disabled={receipts.pending || !payment.orderId}
                                onClick={() => receipts.open(payment.orderId)}
                            >
                                {receipts.ids.includes(payment.orderId)
                                    ? 'View'
                                    : 'Check'}
                            </Button>
                        ),
                    },
                ]}
                rows={payments}
                getRowKey={payment => payment.orderId}
                isLoading={isLoading}
                emptyText={
                    rawCount > 0
                        ? 'Some payments could not be displayed'
                        : 'No payment history'
                }
            />

            {showPagination && (
                <Pagination
                    page={page}
                    pagesCount={isPlaceholderData || !data?.hasNext ? page : page + 1}
                    onPageChange={next => {
                        if (!isPlaceholderData) setPage(next);
                    }}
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
