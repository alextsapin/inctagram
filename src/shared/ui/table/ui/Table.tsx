import type { ReactNode } from 'react';

import css from './table.module.scss';

const SKELETON_ROWS_COUNT = 5;

export type TableColumn<T> = {
    key: string;
    title: string;
    render: (row: T) => ReactNode;
    width?: string;
    align?: 'left' | 'center' | 'right';
};

export type TableProps<T> = {
    columns: TableColumn<T>[];
    rows: T[];
    getRowKey: (row: T) => string;
    isLoading: boolean;
    emptyText: string;
};

export const Table = <T,>({
    columns,
    rows,
    getRowKey,
    isLoading,
    emptyText,
}: TableProps<T>): React.JSX.Element => {
    const renderRows = (): ReactNode => {
        if (isLoading) {
            return Array.from({ length: SKELETON_ROWS_COUNT }, (_, index) => (
                <tr key={index} className={css['skeleton-row']} aria-hidden="true">
                    {columns.map(column => (
                        // eslint-disable-next-line jsx-a11y/control-has-associated-label
                        <td
                            key={column.key}
                            style={{
                                textAlign: column.align ?? 'left',
                            }}
                        >
                            <div className={css['skeleton-cell']} />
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
                    <td
                        key={column.key}
                        style={{
                            textAlign: column.align ?? 'left',
                        }}
                    >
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
                                style={{
                                    width: column.width,
                                    textAlign: column.align ?? 'left',
                                }}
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
