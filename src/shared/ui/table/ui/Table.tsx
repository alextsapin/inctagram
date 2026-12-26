import type { CSSProperties, Key, ReactNode } from 'react';

import { Skeleton } from '../../skeleton';

import css from './table.module.scss';

const SKELETON_ROWS_COUNT = 5;
const DEFAULT_EMPTY_TEXT = 'No data';

type TableAlign = 'left' | 'center' | 'right';

export type TableColumn<T> = {
    key: string;
    title: ReactNode;
    render: (row: T) => ReactNode;
    width?: CSSProperties['width'];
    align?: TableAlign;
};

export type TableProps<T> = {
    columns: TableColumn<T>[];
    rows: T[];
    getRowKey: (row: T) => Key;
    isLoading?: boolean;
    emptyText?: ReactNode;
};

const getColumnStyle = <T,>({
    width,
    align = 'left',
}: TableColumn<T>): CSSProperties => ({
    width,
    textAlign: align,
});

export const Table = <T,>({
    columns,
    rows,
    getRowKey,
    isLoading = false,
    emptyText = DEFAULT_EMPTY_TEXT,
}: TableProps<T>): React.JSX.Element => {
    const renderRows = (): ReactNode => {
        if (isLoading) {
            return Array.from({ length: SKELETON_ROWS_COUNT }, (_, index) => (
                <tr key={index} className={css['skeleton-row']} aria-hidden="true">
                    {columns.map(column => (
                        <td key={column.key} style={getColumnStyle(column)}>
                            <span className={css['skeleton-cell']}>
                                <Skeleton height={16} />
                            </span>
                        </td>
                    ))}
                </tr>
            ));
        }

        if (rows.length === 0) {
            return (
                <tr>
                    <td colSpan={columns.length} className={css['empty-cell']}>
                        {emptyText}
                    </td>
                </tr>
            );
        }

        return rows.map(row => (
            <tr key={getRowKey(row)}>
                {columns.map(column => (
                    <td key={column.key} style={getColumnStyle(column)}>
                        {column.render(row)}
                    </td>
                ))}
            </tr>
        ));
    };

    return (
        <div className={css.wrapper}>
            <table className={css.table} aria-busy={isLoading}>
                <thead>
                    <tr>
                        {columns.map(column => (
                            <th
                                key={column.key}
                                scope="col"
                                style={getColumnStyle(column)}
                            >
                                {column.title}
                            </th>
                        ))}
                    </tr>
                </thead>

                <tbody>{renderRows()}</tbody>
            </table>
        </div>
    );
};
