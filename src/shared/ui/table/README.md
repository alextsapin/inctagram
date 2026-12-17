# Table

Универсальная таблица для отображения структурированных данных в интерфейсе Inctagram.

## Назначение

`Table` — общий UI-компонент для отображения данных в виде строк и колонок. Пример использования в проекте — [история платежей](../../../widgets/my-payments/ui/MyPayments.tsx).

Компонент находится в слое `shared` архитектуры FSD, поскольку не привязан к конкретной сущности или бизнес-логике. Его можно импортировать из любого слоя выше: `entities`, `features`, `widgets`, `pages`.

`Table` отвечает только за отображение данных и визуальные состояния:

-   заголовки колонок;
-   строки и ячейки;
-   скелетон во время загрузки;
-   сообщение, если данных нет.

Компонент не выполняет запросы к серверу, не управляет пагинацией, сортировкой и фильтрацией. Эти задачи остаются на уровне родительского компонента.

## Импорт

```tsx
import { Table, type TableColumn } from '@/shared/ui/table';
```

Импортируй компонент через публичный API слайса (`index.ts`). Не используй прямые пути к внутренним файлам `ui/`.

## Свойства (Props)

| Prop        | Тип                  | По умолчанию | Назначение                                                |
| :---------- | :------------------- | :----------- | :-------------------------------------------------------- |
| `columns`   | `TableColumn<T>[]`   | —            | Конфигурация колонок (обязательный)                       |
| `rows`      | `T[]`                | —            | Массив данных для отображения (обязательный)              |
| `getRowKey` | `(row: T) => string` | —            | Функция получения уникального ключа строки (обязательный) |
| `isLoading` | `boolean`            | —            | Состояние загрузки (обязательный)                         |
| `emptyText` | `string`             | —            | Текст при отсутствии данных (обязательный)                |

### Конфигурация колонки

```ts
import type { ReactNode } from 'react';

export type TableColumn<T> = {
    key: string;
    title: string;
    render: (row: T) => ReactNode;
    width?: string;
    align?: 'left' | 'center' | 'right';
};
```

| Prop     | Тип                             | Назначение                                 |
| :------- | :------------------------------ | :----------------------------------------- |
| `key`    | `string`                        | Уникальный идентификатор колонки           |
| `title`  | `string`                        | Заголовок колонки                          |
| `render` | `(row: T) => ReactNode`         | Функция отображения содержимого ячейки     |
| `width`  | `string`                        | Ширина колонки, например `150px` или `20%` |
| `align`  | `'left' \| 'center' \| 'right'` | Выравнивание содержимого ячеек и заголовка |

### Generic-типизация

`Table` использует обобщённый тип `T`. Он определяет структуру данных, которые передаются в таблицу.

Тип передаётся через `TableColumn<T>` и `TableProps<T>`, поэтому TypeScript проверяет доступность полей внутри `render` и `getRowKey`.

В истории платежей тип `Payment` импортируется из `@/entities/payment`. Для `TableColumn<Payment>` TypeScript подсказывает доступные поля платежа внутри `render`.

## Как работает

### 1. Отображение заголовков

Заголовки формируются автоматически из массива `columns`.

Для каждой колонки создаётся элемент `<th>`, содержимое которого определяется свойством `title`.

### 2. Отображение строк

Для каждой записи из `rows` создаётся строка `<tr>`.

Уникальный ключ строки определяется функцией `getRowKey`. Обычно используется `id` сущности.

Для каждой ячейки вызывается `render`, которому передаётся объект текущей строки.

Это позволяет отображать обычные значения, форматированные даты, цены, статусы и другие React-элементы.

### 3. Состояние загрузки

Когда `isLoading === true`, вместо данных отображается скелетон из 5 строк.

Количество строк задаётся константой `SKELETON_ROWS_COUNT` внутри компонента.

Скелетон не зависит от структуры конкретной сущности: количество ячеек соответствует количеству колонок.

### 4. Пустое состояние

Когда загрузка завершена и `rows.length === 0`, отображается одна строка с сообщением `emptyText`.

Ячейка занимает всю ширину таблицы благодаря `colSpan={columns.length}`.

### 5. Обычное состояние

Когда данные загружены и массив `rows` не пустой, таблица отображает все полученные записи.

## Практические примеры

### 1. Простая таблица

```tsx
import { Table, type TableColumn } from '@/shared/ui/table';

type User = {
    id: string;
    username: string;
    email: string;
};

const columns: TableColumn<User>[] = [
    {
        key: 'username',
        title: 'Username',
        render: user => user.username,
    },
    {
        key: 'email',
        title: 'Email',
        render: user => user.email,
    },
];

const users: User[] = [
    {
        id: '1',
        username: 'John',
        email: 'john@example.com',
    },
    {
        id: '2',
        username: 'Anna',
        email: 'anna@example.com',
    },
];

export const UsersTable = (): React.JSX.Element => (
    <Table
        columns={columns}
        rows={users}
        getRowKey={user => user.id}
        isLoading={false}
        emptyText="No users found"
    />
);
```

### 2. Форматирование значений

В [конфигурации колонок](../../../widgets/my-payments/ui/lib/paymentColumns.ts) функции `render` форматируют даты, цену, тип подписки и способ оплаты.

```tsx
import { formatPaymentType, type Payment } from '@/entities/payment';
import { formatSubscriptionType } from '@/entities/subscription';
import { formatCurrency, formatNumericDate } from '@/shared/lib';
import type { TableColumn } from '@/shared/ui/table';

export const paymentColumns: TableColumn<Payment>[] = [
    {
        key: 'paidAt',
        title: 'Date of Payment',
        render: payment => formatNumericDate(payment.paidAt),
    },
    {
        key: 'subscriptionEndsAt',
        title: 'End date of subscription',
        render: payment => formatNumericDate(payment.subscriptionEndsAt),
    },
    {
        key: 'price',
        title: 'Price',
        align: 'right',
        render: payment => formatCurrency(payment.price, payment.currency),
    },
    {
        key: 'subscriptionType',
        title: 'Subscription Type',
        render: payment => formatSubscriptionType(payment.subscriptionType),
    },
    {
        key: 'paymentType',
        title: 'Payment Type',
        render: payment => formatPaymentType(payment.paymentType),
    },
];
```

Форматирование остаётся снаружи `Table`, в конфигурации конкретной таблицы.

### 3. Использование с серверным запросом

`Table` не выполняет запрос самостоятельно. Родительский компонент получает данные с сервера и передаёт их через `rows`.

Оба следующих примера рассчитаны на файл рядом с `MyPayments.tsx` в `src/widgets/my-payments/ui/`. Отсюда колонки доступны по относительному пути `./lib/paymentColumns`.

```tsx
'use client';

import { useMyPayments } from '@/entities/payment';
import { ErrorState } from '@/shared/ui/error-state';
import { Table } from '@/shared/ui/table';

import { paymentColumns } from './lib/paymentColumns';

const DEFAULT_PAGE = 1;
const DEFAULT_PAGE_SIZE = 10;

export const PaymentsTable = (): React.JSX.Element => {
    const { data, isLoading, isLoadingError, refetch } = useMyPayments(
        DEFAULT_PAGE,
        DEFAULT_PAGE_SIZE,
    );

    if (isLoadingError) {
        return (
            <ErrorState
                title="Failed to load payment history"
                description="Check your internet connection or try again later."
                onRetry={() => refetch()}
            />
        );
    }

    return (
        <Table
            columns={paymentColumns}
            rows={data?.items ?? []}
            getRowKey={payment => payment.id}
            isLoading={isLoading}
            emptyText="No payment history"
        />
    );
};
```

При первой загрузке `isLoading` включает скелетон. При фоновом обновлении `isFetching` может быть равен `true`, пока таблица показывает данные из кеша. При ошибке обновления виджет сохраняет таблицу и показывает [Alert](../alert/README.md).

### 4. Использование с пагинацией

Пагинация не встроена в `Table`. Она располагается снаружи и управляется родительским компонентом.

В примере показано управление страницей и её размером. Обработка ошибок описана в [документации ErrorState](../error-state/README.md).

```tsx
'use client';

import { useState } from 'react';

import { useMyPayments } from '@/entities/payment';
import { Pagination } from '@/shared/ui/pagination';
import { Table } from '@/shared/ui/table';

import { paymentColumns } from './lib/paymentColumns';

const DEFAULT_PAGE = 1;
const DEFAULT_PAGE_SIZE = 10;

export const PaymentsTable = (): React.JSX.Element => {
    const [page, setPage] = useState(DEFAULT_PAGE);
    const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);

    const { data, isLoading } = useMyPayments(page, pageSize);

    return (
        <>
            <Table
                columns={paymentColumns}
                rows={data?.items ?? []}
                getRowKey={payment => payment.id}
                isLoading={isLoading}
                emptyText="No payment history"
            />

            {!isLoading && data && data.items.length > 0 && (
                <Pagination
                    page={page}
                    pagesCount={data.pagesCount}
                    onPageChange={setPage}
                    pageSize={pageSize}
                    pageSizeOptions={[10, 20, 30, 50, 100]}
                    onPageSizeChange={size => {
                        setPageSize(size);
                        setPage(DEFAULT_PAGE);
                    }}
                />
            )}
        </>
    );
};
```

При смене размера страницы виджет возвращается на первую страницу. Пока загружается новая страница, `keepPreviousData` сохраняет предыдущие строки. В `MyPayments` проверка доступности страницы выполняется после получения ответа, когда `isPlaceholderData` равен `false`. Если число страниц уменьшилось, виджет переходит на последнюю доступную страницу. При пустой истории пагинация скрыта.

## Стилизация

Основные стили находятся в `table.module.scss`.

| Элемент         | Назначение                                  |
| :-------------- | :------------------------------------------ |
| `wrapper`       | Обёртка таблицы с горизонтальной прокруткой |
| `table`         | Основная таблица                            |
| `skeleton-row`  | Строка скелетона                            |
| `skeleton-cell` | Имитация содержимого ячейки                 |
| `empty-cell`    | Ячейка пустого состояния                    |

Ширина таблицы составляет 100% от родительского контейнера. Для колонок можно задавать `width`, а для содержимого — `align`.

## Как устроен код

```text
table/
├── ui/
│   ├── Table.tsx
│   └── table.module.scss
├── index.ts
└── README.md
```

-   `ui/Table.tsx` — типы `TableColumn` и `TableProps`, разметка таблицы и логика отображения трёх состояний.
-   `ui/table.module.scss` — оформление таблицы, ячеек, скелетона и пустого состояния.
-   `index.ts` — публичный экспорт компонента и его типов.
-   `README.md` — документация по использованию.

## Ограничения текущего API

-   Сортировки нет. Если она понадобится, её состояние и обработку лучше реализовать на уровне родительского компонента.
-   Пагинация не встроена. Таблица отображает только те записи, которые переданы через `rows`.
-   Фильтрации нет. Фильтрование данных выполняется снаружи.
-   Компонент не обрабатывает ошибки серверных запросов. Ошибки должны обрабатываться родительским компонентом.
-   Скелетон всегда отображает 5 строк. Количество задаётся внутри компонента.
-   Таблица не поддерживает встроенные редактирование и удаление записей. При необходимости интерактивные элементы передаются через `render`.

`Table` отвечает за универсальное отображение данных. Запросы, бизнес-логику, пагинацию, сортировку и фильтрацию оставляй на уровне компонентов, которые используют таблицу.
