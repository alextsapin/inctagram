# Table

Типизированная таблица с состояниями загрузки, пустого результата и данных.

## Назначение

`Table` строит таблицу по описанию колонок и массиву записей. В Inctagram её использует [история платежей](../../../widgets/my-payments/ui/MyPayments.tsx).

Компонент находится в слое `shared` архитектуры FSD. Родительский компонент получает данные, определяет формат ячеек и управляет пагинацией, сортировкой и фильтрацией.

## Публичный API

```tsx
import { Table, type TableColumn, type TableProps } from '@/shared/ui/table';
```

Компонент и оба типа доступны через [index.ts](./index.ts).

### Свойства `TableProps<T>`

| Свойство    | Тип                     | Обязательное | По умолчанию | Назначение                                                                         |
| ----------- | ----------------------- | ------------ | ------------ | ---------------------------------------------------------------------------------- |
| `columns`   | `TableColumn<T>[]`      | Да           | —            | Колонки в порядке отображения                                                      |
| `rows`      | `T[]`                   | Да           | —            | Записи для текущей страницы                                                        |
| `getRowKey` | `(row: T) => React.Key` | Да           | —            | Возвращает стабильный уникальный ключ строки, например строковый или числовой `id` |
| `isLoading` | `boolean`               | Нет          | `false`      | Показывает пять строк загрузки                                                     |
| `emptyText` | `ReactNode`             | Нет          | `'No data'`  | Текст или JSX для пустой таблицы                                                   |

Значения по умолчанию действуют, когда свойство пропущено или равно `undefined`. Например, `emptyText={null}` оставляет пустую ячейку без текста.

### Конфигурация колонки `TableColumn<T>`

| Поле     | Тип                                 | Обязательное | По умолчанию | Назначение                                                                      |
| -------- | ----------------------------------- | ------------ | ------------ | ------------------------------------------------------------------------------- |
| `key`    | `string`                            | Да           | —            | Уникальный идентификатор среди колонок. Может отличаться от имени поля строки   |
| `title`  | `ReactNode`                         | Да           | —            | Содержимое заголовка `<th scope="col">`, включая текст, JSX или иконку          |
| `render` | `(row: T) => ReactNode`             | Да           | —            | Получает всю запись и возвращает содержимое ячейки                              |
| `width`  | `CSSProperties['width']`            | Нет          | Авто         | Ширина числом в пикселях или строкой CSS, например `160`, `'160px'` или `'40%'` |
| `align`  | `'left'` \| `'center'` \| `'right'` | Нет          | `'left'`     | Выравнивание заголовка, данных и скелетона                                      |

Браузер рассчитывает итоговую ширину колонки с учётом содержимого и доступного места. На узком экране широкую таблицу можно прокручивать внутри её обёртки.

### Generic-типизация

`T` описывает одну запись. TypeScript выводит его из `rows` и `columns` и проверяет обращения к полям в `render` и `getRowKey`. Если строки пока пусты, тип можно задать через `TableColumn<User>[]` или явно указать `<Table<User> ... />`.

В истории платежей колонки имеют тип `TableColumn<Payment>[]`. Поэтому функция `render` в колонке цены получает и сумму, и валюту платежа.

## Как работает

Заголовки всегда видны. Для тела таблицы компонент выбирает первое подходящее состояние.

1. **Загрузка.** При `isLoading={true}` таблица показывает пять строк, даже если в `rows` есть данные. В каждой ячейке находится общий [Skeleton](../skeleton/README.md). На таблице установлен `aria-busy="true"`, а на строках загрузки — `aria-hidden="true"`. При включённом `prefers-reduced-motion` скелетон отключает анимацию.
2. **Пустое состояние.** После загрузки при `rows.length === 0` одна ячейка с `emptyText` занимает все колонки благодаря `colSpan={columns.length}`.
3. **Данные.** Для каждой записи создаётся `<tr>` с ключом из `getRowKey`. Каждая колонка формирует свою ячейку через `render(row)`.

В двух последних состояниях таблица имеет `aria-busy="false"`.

## Использование в Next.js

`Table` можно использовать в серверных и клиентских компонентах. Для статической таблицы достаточно определить `columns` и `getRowKey` на сервере и там же отрисовать `Table`.

Если виджет управляет страницей через `useState` или получает данные через `useMyPayments`, добавь `'use client'` в файл виджета. Передавай через границу сервера и клиента сериализуемые данные. Функции `render` и `getRowKey` объявляй или импортируй на стороне, где создаёшь таблицу.

## Практические примеры

### 1. Строковые идентификаторы и настройки по умолчанию

В этом примере достаточно трёх обязательных свойств. Если массив пользователей пуст, таблица покажет `No data`.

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
        width: 160,
        render: user => user.username,
    },
    {
        key: 'email',
        title: 'Email',
        width: '60%',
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
    <Table columns={columns} rows={users} getRowKey={user => user.id} />
);
```

### 2. Числовые идентификаторы и JSX

Колонка `fullName` объединяет два поля. Заголовок с подсказкой и сообщение для пустого списка передаются как JSX.

```tsx
import { Table, type TableColumn } from '@/shared/ui/table';

type Contact = { id: number; firstName: string; lastName: string };

const columns: TableColumn<Contact>[] = [
    {
        key: 'id',
        title: <abbr title="Identifier">ID</abbr>,
        width: '80px',
        align: 'center',
        render: contact => contact.id,
    },
    {
        key: 'fullName',
        title: 'Name',
        render: contact => `${contact.firstName} ${contact.lastName}`,
    },
];

export const ContactsTable = ({
    contacts,
}: {
    contacts: Contact[];
}): React.JSX.Element => (
    <Table
        columns={columns}
        rows={contacts}
        getRowKey={contact => contact.id}
        emptyText={<em>No contacts yet</em>}
    />
);
```

### 3. Форматирование значений в MyPayments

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

### 4. Использование с серверным запросом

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

### 5. Использование с пагинацией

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
| `skeleton-row`  | Строка загрузки высотой 52 px               |
| `skeleton-cell` | Обёртка общего Skeleton шириной до 140 px   |
| `empty-cell`    | Ячейка пустого состояния                    |

Высота скелетона составляет 16 px, радиус скругления — 4 px. За цвет и анимацию отвечает общий компонент `Skeleton`.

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

## Проверки

Запусти `pnpm test:table` для проверки разметки и трёх состояний. Если в `LAYOUT_CHROMIUM_PATH` указан путь к Chromium, тест также проверит размеры и выравнивание, отключение анимации и прокрутку. Интеграцию с `MyPayments` проверяет `pnpm test:payment` после `pnpm build` с той же переменной окружения.
