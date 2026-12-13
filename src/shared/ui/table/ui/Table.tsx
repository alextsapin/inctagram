import { Skeleton } from '../../skeleton';

import styles from './table.module.scss';

type TableAlign = 'left' | 'center' | 'right';

export type TableColumn<Row> = {
    // Ключ свойства строки.
    // Он нужен для типобезопасности и уникального key столбца.
    key: keyof Row;

    // Заголовок столбца
    title: React.ReactNode;

    // Определяет содержимое ячейки.
    // В render передаётся вся строка текущего типа Row.
    render: (row: Row) => React.ReactNode;

    // Горизонтальное выравнивание заголовка и содержимого ячейки
    align?: TableAlign;
};

export type TableProps<Row> = {
    // Описание столбцов таблицы
    columns: TableColumn<Row>[];

    // Строки таблицы
    rows: Row[];

    // Возвращает уникальный key для каждой строки
    getRowKey: (row: Row) => React.Key;

    // Переключает таблицу в состояние загрузки
    isLoading?: boolean;

    // Текст для пустого состояния
    emptyText?: React.ReactNode;
};

const DEFAULT_EMPTY_TEXT = 'No data';

export function Table<Row>({
    columns,
    rows,
    getRowKey,
    isLoading = false,
    emptyText = DEFAULT_EMPTY_TEXT,
}: TableProps<Row>): React.JSX.Element {
    // Пустое состояние показывается только после завершения загрузки.
    const isEmpty = !isLoading && rows.length === 0;

    return (
        <div className={styles.wrapper}>
            <table
                className={styles.table}
                // Помогает скринридерам понять,
                // что данные таблицы сейчас загружаются.
                aria-busy={isLoading}
            >
                <thead>
                    <tr>
                        {columns.map(column => (
                            <th
                                key={String(column.key)}
                                scope="col"
                                className={styles[column.align ?? 'left']}
                            >
                                {column.title}
                            </th>
                        ))}
                    </tr>
                </thead>

                <tbody>
                    {isLoading ? (
                        <tr>
                            {columns.map(column => (
                                <td
                                    key={String(column.key)}
                                    className={styles[column.align ?? 'left']}
                                >
                                    {/* Skeleton отображается отдельно в каждой колонке */}
                                    <Skeleton />
                                </td>
                            ))}
                        </tr>
                    ) : isEmpty ? (
                        <tr>
                            <td
                                className={styles.empty}
                                // Число объединённых колонок равно
                                // количеству переданных столбцов.
                                colSpan={columns.length}
                            >
                                {emptyText}
                            </td>
                        </tr>
                    ) : (
                        rows.map(row => (
                            <tr key={getRowKey(row)}>
                                {columns.map(column => (
                                    <td
                                        key={String(column.key)}
                                        className={styles[column.align ?? 'left']}
                                    >
                                        {/* render полностью определяет содержимое ячейки */}
                                        {column.render(row)}
                                    </td>
                                ))}
                            </tr>
                        ))
                    )}
                </tbody>
            </table>
        </div>
    );
}