import type { CSSProperties, Key, ReactNode } from 'react';

import { Skeleton } from '../../skeleton';

import styles from './table.module.scss';

type TableAlign = 'left' | 'center' | 'right';

export type TableColumn<Row> = {
    // Уникальный идентификатор столбца; не обязан совпадать с полем строки.
    key: string;

    // Содержимое заголовка.
    title: ReactNode;

    // Определяет содержимое ячейки; получает всю типизированную строку.
    render: (row: Row) => ReactNode;

    // Ширина столбца.
    width?: CSSProperties['width'];

    // Выравнивание заголовка и ячеек; по умолчанию left.
    align?: TableAlign;
};

export type TableProps<Row> = {
    // Описание столбцов.
    columns: TableColumn<Row>[];

    // Строки данных.
    rows: Row[];

    // Уникальный стабильный ключ каждой строки.
    getRowKey: (row: Row) => Key;

    // Показывает скелетоны вместо данных; по умолчанию false.
    isLoading?: boolean;

    // Содержимое пустого состояния; по умолчанию "No data".
    emptyText?: ReactNode;
};

const DEFAULT_EMPTY_TEXT = 'No data';

export const Table = <Row,>({
    columns,
    rows,
    getRowKey,
    isLoading = false,
    emptyText = DEFAULT_EMPTY_TEXT,
}: TableProps<Row>): React.JSX.Element => {
    const isEmpty = !isLoading && rows.length === 0;

    let tableBody: ReactNode;

    if (isLoading) {
        tableBody = (
            <tr>
                {columns.map(column => (
                    <td
                        key={column.key}
                        className={styles[column.align ?? 'left']}
                        style={{ width: column.width }}
                    >
                        <Skeleton />
                    </td>
                ))}
            </tr>
        );
    } else if (isEmpty) {
        tableBody = (
            <tr>
                <td className={styles.empty} colSpan={columns.length}>
                    {emptyText}
                </td>
            </tr>
        );
    } else {
        tableBody = rows.map(row => (
            <tr key={getRowKey(row)}>
                {columns.map(column => (
                    <td
                        key={column.key}
                        className={styles[column.align ?? 'left']}
                        style={{ width: column.width }}
                    >
                        {column.render(row)}
                    </td>
                ))}
            </tr>
        ));
    }

    return (
        <div className={styles.wrapper}>
            <table className={styles.table} aria-busy={isLoading}>
                <thead>
                    <tr>
                        {columns.map(column => (
                            <th
                                key={column.key}
                                scope="col"
                                className={styles[column.align ?? 'left']}
                                style={{ width: column.width }}
                            >
                                {column.title}
                            </th>
                        ))}
                    </tr>
                </thead>

                <tbody>{tableBody}</tbody>
            </table>
        </div>
    );
};
