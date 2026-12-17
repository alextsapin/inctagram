Свойства (Props) (API) - Напиши так, что бы можно было вставить как таблицу (скопировал из чата и вставил).
Практические примеры вместо пример
Распиши в примере как выглядят табы.
Можешь взять примериз проекта(буду еще править, уберу кнопочки и отдельное отображение в пути)

Состояния опиши разные сосотояния
Как устроен код - отдельный пункт
Использование в Next.js
Ограничения текущего API - если есть

# Table

Универсальная таблица для отображения типизированных строк данных.

## Назначение

`Table` строит таблицу из массива столбцов и массива строк. Для каждого столбца можно задать заголовок, содержимое ячейки, выравнивание и ширину.

Компонент подходит для разных наборов данных: тип строки задаётся через TypeScript-дженерик, а функция `render` получает строку целиком. Уникальный ключ каждой строки компонент получает через `getRowKey`.

Таблица поддерживает три состояния: данные, загрузка и пустой результат. На узком экране её можно прокручивать по горизонтали.

## Импорт

```tsx
import { Table, type TableColumn } from '@/shared/ui/table';
```

Импортируй компонент и типы через публичный API `index.ts`, а не напрямую из `ui/Table`.

## Свойства (Props)

```md
| Prop        | Тип                  | Обязательный | По умолчанию | Назначение                         |
| ----------- | -------------------- | ------------ | ------------ | ---------------------------------- |
| `columns`   | `TableColumn<Row>[]` | Да           | —            | Описание столбцов таблицы          |
| `rows`      | `Row[]`              | Да           | —            | Строки с данными                   |
| `getRowKey` | `(row: Row) => Key`  | Да           | —            | Возвращает уникальный ключ строки  |
| `isLoading` | `boolean`            | Нет          | `false`      | Показывает скелетоны вместо данных |
| `emptyText` | `ReactNode`          | Нет          | `No data`    | Содержимое пустого состояния       |
```

Столбец описывается типом `TableColumn<Row>`:

```md
| Поле     | Тип                             | Назначение                                          |
| -------- | ------------------------------- | --------------------------------------------------- |
| `key`    | `string`                        | Уникальный идентификатор столбца                    |
| `title`  | `ReactNode`                     | Содержимое заголовка столбца                        |
| `render` | `(row: Row) => ReactNode`       | Возвращает содержимое ячейки                        |
| `width`  | `CSSProperties['width']`        | Задаёт ширину ячеек столбца                         |
| `align`  | `'left' \| 'center' \| 'right'` | Выравнивание заголовка и ячеек; по умолчанию `left` |
```

`key` столбца должен быть уникальным среди `columns`. Это идентификатор столбца, а не обязательно имя поля в объекте строки. Содержимое ячейки задаёт `render`.

`getRowKey` должен возвращать стабильное уникальное значение для каждой строки — например, `id` платежа или пользователя.

## Практические примеры

### Таблица платежей

TablePreview.tsx

```tsx
'use client';

import { useState } from 'react';

import { Table, type TableColumn } from '@/shared/ui/table';

type User = {
    id: number;
    'Date of Payment': string;
    'End date of subscription': string;
    Price: string;
    'Subscription Type': string;
    'Payment Type': string;
};

type TableMode = 'data' | 'loading' | 'empty';

const users: User[] = [
    {
        id: 1,
        'Date of Payment': '12.12.2022',
        'End date of subscription': '12.12.2022',
        Price: '$10',
        'Subscription Type': '1 day',
        'Payment Type': 'Stripe',
    },
    {
        id: 2,
        'Date of Payment': '12.12.2022',
        'End date of subscription': '12.12.2022',
        Price: '$50',
        'Subscription Type': '7 days',
        'Payment Type': 'Stripe',
    },
    {
        id: 3,
        'Date of Payment': '12.12.2022',
        'End date of subscription': '12.12.2022',
        Price: '$100',
        'Subscription Type': '1 month',
        'Payment Type': 'Paypal',
    },
];

const columns: TableColumn<User>[] = [
    {
        key: 'Date of Payment',
        title: 'Date of Payment',
        render: user => user['Date of Payment'],
        align: 'left',
    },
    {
        key: 'End date of subscription',
        title: 'End date of subscription',
        render: user => user['End date of subscription'],
        align: 'left',
    },
    {
        key: 'Price',
        title: 'Price',
        render: user => user['Price'],
        align: 'center',
    },
    {
        key: 'Subscription Type',
        title: 'Subscription Type',
        render: user => user['Subscription Type'],
        align: 'left',
    },
    {
        key: 'Payment Type',
        title: 'Payment Type',
        render: user => user['Payment Type'],
        align: 'left',
    },
];

export default function TablePreview(): React.JSX.Element {
    // Текущее состояние временного примера:
    // данные, загрузка или пустой список.
    const [mode, setMode] = useState<TableMode>('data');

    // Во время загрузки и в пустом состоянии
    // передаём пустой массив строк.
    const rows = mode === 'data' ? users : [];

    return (
        <main>
            <div>
                <button type="button" onClick={() => setMode('data')}>
                    Data
                </button>

                <button type="button" onClick={() => setMode('loading')}>
                    Loading
                </button>

                <button type="button" onClick={() => setMode('empty')}>
                    Empty
                </button>
            </div>

            <Table
                columns={columns}
                rows={rows}
                getRowKey={user => user.id}
                isLoading={mode === 'loading'}
                emptyText="Users not found"
            />
        </main>
    );
}
```

Table.tsx

```tsx
import { Skeleton } from '../../skeleton';
import type { CSSProperties, Key, ReactNode } from 'react';

import styles from './table.module.scss';

type TableAlign = 'left' | 'center' | 'right';

export type TableColumn<Row> = {
    // Уникальный идентификатор столбца; не обязан совпадать с полем строки.
    key: string;

    // Содержимое заголовка.
    title: ReactNode;

    // Определяет содержимое ячейки; получает всю типизированную строку.
    render: (row: Row) => ReactNode;

    // Ширина столбца, применяемая к заголовку и ячейкам.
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
                                    style={{ width: column.width }}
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
                                        style={{ width: column.width }}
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
```

Таблица будет выглядеть примерно так:

| Date of Payment | End date of subscription | Price | Subscription Type | Payment Type |
| --------------- | ------------------------ | ----- | ----------------- | ------------ |
| 12.12.2022      | 12.12.2022               | $10   | 1 day             | Stripe       |
| 12.12.2022      | 12.12.2022               | $50   | 7 days            | Stripe       |

Названия полей в реальной интеграции можно заменить на тип и данные конкретной страницы.

### Демонстрация состояний

В `TablePreview.tsx` состояние переключается между `data`, `loading` и `empty`. Для загрузки и пустого результата передаётся пустой массив строк; `isLoading` определяет, показывать ли скелетоны или текст пустого состояния.

```tsx
type TableMode = 'data' | 'loading' | 'empty';

const rows = mode === 'data' ? payments : [];

<Table
    columns={columns}
    rows={rows}
    getRowKey={payment => payment.id}
    isLoading={mode === 'loading'}
    emptyText="Payments not found"
/>;
```

Временные кнопки в `TablePreview.tsx` только переключают режим для демонстрации. Сам `TablePreview` и маршрут `/table-preview` не являются частью публичного API таблицы и не нужны для её использования в реальной странице.

## Состояния

| Состояние        | Что отображает компонент                                                                                                                      |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Данные           | Для каждой строки из `rows` создаётся строка `<tr>`. Содержимое каждой ячейки возвращает `render`.                                            |
| Загрузка         | При `isLoading={true}` отображается строка скелетонов — по одному в каждой колонке. Загрузка имеет приоритет над данными и пустым состоянием. |
| Пустой результат | Если загрузка завершена и `rows` пуст, показывается `emptyText` в ячейке, объединяющей все столбцы через `colSpan`.                           |

## Как устроен код

```text
table/
├── ui/
│   ├── Table.tsx          # Компонент, типы API и разметка состояний
│   └── table.module.scss  # Стили таблицы и горизонтальной прокрутки
└── index.ts               # Публичный API
```

-   `Table.tsx` создаёт семантическую разметку `<table>`, `<thead>`, `<tbody>`, `<th>` и `<td>`.
-   `TableColumn<Row>` типизирует описание столбцов и аргумент функции `render`.
-   `TableProps<Row>` описывает пропсы компонента.
-   `table.module.scss` задаёт оформление таблицы и прокрутку обёртки на узком экране.
-   `index.ts` экспортирует компонент и его публичные типы.
-   `TablePreview.tsx` — демонстрационный компонент. В production-страницах следует использовать `Table` напрямую.

## Использование в Next.js

`Table` не использует React-хуки и обработчики событий, поэтому сам компонент не требует директивы `'use client'`. Его можно использовать как в Server Component, так и в Client Component.

Для показа загрузки или переключения демонстрационных состояний нужен компонент-родитель с состоянием. Такой родитель должен быть клиентским и начинаться с директивы `'use client'`. Именно так устроен временный `TablePreview.tsx`.

## Ограничения текущего API

-   Сортировка, фильтрация, пагинация и выбор строк не входят в API `Table`; их должна реализовать страница или отдельный компонент.
-   Во время загрузки отображается одна строка скелетонов, количество строк скелетонов не настраивается.
-   `columns` ожидается непустым массивом: отдельной обработки таблицы без столбцов нет.
-   `width` задан в типе столбца и применяется к ячейкам `<td>`, но сейчас не передаётся заголовку `<th>`.
