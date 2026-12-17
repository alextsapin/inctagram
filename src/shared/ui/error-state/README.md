# ErrorState

`ErrorState` заменяет содержимое раздела, когда загрузка завершилась ошибкой и показывать пока нечего. Компонент выводит заголовок, описание, кнопку Retry и необязательную ссылку Support.

## Когда использовать ErrorState и Alert

| Сценарий | Компонент | Поведение |
| --- | --- | --- |
| Не удалось впервые загрузить историю платежей | `ErrorState` | Заменяет таблицу и предлагает повторить запрос |
| При обновлении произошла ошибка, но в кеше есть данные | [`Alert`](../alert/README.md) с `type="error"` | Сообщает о сбое, сохраняя таблицу и пагинацию |
| Пользователь успешно выполнил действие, например сохранил профиль | `Alert` с `type="success"` | Подтверждает действие, сохраняя содержимое страницы |

Для одной ошибки выбирайте один компонент. При успешном ответе с пустым списком покажите пустое состояние [таблицы](../table/README.md).

## Props

| Prop          | Type          | Required | Default | Description                                 |
|---------------|---------------|----------|---------|---------------------------------------------|
| `title`       | `string`      | Да       | —       | Заголовок ошибки                            |
| `description` | `string`      | Да       | —       | Описание ошибки                             |
| `onRetry`     | `() => void`  | Да       | —       | Callback для повторного выполнения операции |
| `isLoading`   | `boolean`     | Нет      | `false` | Состояние выполнения повторной попытки      |
| `supportUrl`  | `string`      | Нет      | —       | URL страницы поддержки                      |

## Повторная загрузка

Родитель передаёт обработчик `onRetry` и состояние запроса. При `isLoading={true}` кнопка отключена и показывает `Loading...`. Ссылка `supportUrl` открывается в новой вкладке с `rel="noopener noreferrer"`.

```tsx
'use client';

import { ErrorState } from '@/shared/ui/error-state';

type LoadErrorProps = {
    retry: () => void;
    isFetching: boolean;
    supportUrl?: string;
};

export const LoadError = ({
    retry,
    isFetching,
    supportUrl,
}: LoadErrorProps): React.JSX.Element => (
    <ErrorState
        title="Failed to load data"
        description="Check your internet connection or try again later."
        onRetry={retry}
        isLoading={isFetching}
        supportUrl={supportUrl}
    />
);
```

## Пример с TanStack Query

В [MyPayments](../../../widgets/my-payments/ui/MyPayments.tsx) признак `isLoadingError` означает ошибку без данных. При повторном запросе `isLoading` снова становится `true`. Время предыдущей ошибки позволяет оставить на экране заблокированную кнопку Retry до получения ответа.

При `isRefetchError` сохраните содержимое и покажите `Alert`. В примере ниже `children` — это содержимое раздела. После закрытия уведомления запоминается только `errorUpdatedAt`. Обычный рендер не открывает его повторно. При следующем сбое время ошибки меняется, а после успешного обновления `isRefetchError` становится `false`.

```tsx
'use client';

import { useState, type ReactNode } from 'react';

import type { UseQueryResult } from '@tanstack/react-query';

import type { MyPaymentsResponse } from '@/entities/payment';
import { Alert } from '@/shared/ui/alert';
import { ErrorState } from '@/shared/ui/error-state';

type PaymentContentProps = {
    query: UseQueryResult<MyPaymentsResponse, Error>;
    children: ReactNode;
};

export const PaymentContent = ({
    query,
    children,
}: PaymentContentProps): React.JSX.Element => {
    const [dismissedErrorAt, setDismissedErrorAt] = useState<number | null>(null);
    const { errorUpdatedAt, isFetching, isLoading, isLoadingError, isRefetchError } = query;

    if (isLoadingError || (isLoading && errorUpdatedAt > 0)) {
        return (
            <ErrorState
                title="Failed to load payment history"
                description="Check your internet connection or try again later."
                onRetry={() => query.refetch()}
                isLoading={isFetching}
            />
        );
    }

    return (
        <>
            <Alert
                open={isRefetchError && dismissedErrorAt !== errorUpdatedAt}
                onClose={() => setDismissedErrorAt(errorUpdatedAt)}
                type="error"
                message="Could not refresh payment history. Showing previously loaded data."
            />
            {children}
        </>
    );
};
```

## Структура

```text
error-state/
├── ui/
│   ├── error-state.tsx
│   └── error-state.module.scss
├── index.ts
└── README.md
```
