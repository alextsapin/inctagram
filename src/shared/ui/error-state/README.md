# ErrorState

`ErrorState` — универсальный компонент для отображения ошибки при загрузке данных или выполнении операции. Показывает заголовок, описание ошибки, кнопку повторной попытки и необязательную ссылку на поддержку.

Компонент находится в `shared/ui` и может использоваться в разных частях приложения.

## Props

| Prop          | Type          | Required | Default | Description                                 |
|---------------|---------------|----------|---------|---------------------------------------------|
| `title`       | `string`      | Да       | —       | Заголовок ошибки                            |
| `description` | `string`      | Да       | —       | Описание ошибки                             |
| `onRetry`     | `() => void`  | Да       | —       | Callback для повторного выполнения операции |
| `isLoading`   | `boolean`     | Нет      | `false` | Состояние выполнения повторной попытки      |
| `supportUrl`  | `string`      | Нет      | —       | URL страницы поддержки                      |

## Usage

### Basic usage

```tsx
import { ErrorState } from '@/shared/ui/error-state';

export const Example = (): React.JSX.Element => {
    const handleRetry = (): void => {
        // Повторная загрузка данных
    };

    return (
        <ErrorState
            title="Something went wrong"
            description="Unable to load the data. Please try again."
            onRetry={handleRetry}
        />
    );
};
```

### With loading state

Для отображения состояния повторной загрузки можно передать `isLoading`.

Пока значение `isLoading` равно `true`:
- кнопка Retry становится неактивной;
- вместо текста Retry отображается Loading...

```tsx
'use client';

import { useState } from 'react';

import { ErrorState } from '@/shared/ui/error-state';

export const Example = (): React.JSX.Element => {
    const [isLoading, setIsLoading] = useState(false);

    const handleRetry = async (): Promise<void> => {
        setIsLoading(true);

        try {
            // Повторная загрузка данных
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <ErrorState
            title="Failed to load data"
            description="An error occurred while loading the data."
            onRetry={handleRetry}
            isLoading={isLoading}
        />
    );
};
```

### With support link

Для отображения ссылки на поддержку передайте `supportUrl`.

```tsx
<ErrorState
    title="Something went wrong"
    description="Please try again later or contact support."
    onRetry={handleRetry}
    supportUrl="https://example.com/support"
/>
```

Ссылка открывается в новой вкладке с атрибутами `rel="noopener noreferrer"`.

## Features

- Универсальное отображение ошибок.
- Настраиваемые заголовок и описание.
- Повторное выполнение операции через `onRetry`.
- Блокировка кнопки во время повторной загрузки.
- Необязательная ссылка на поддержку.
- Адаптация текста кнопки в зависимости от состояния загрузки.

## Structure

```text
error-state/
├── ui/
│   ├── ErrorState.tsx
│   └── error-state.module.scss
├── index.ts
└── README.md
```

## Limitations

- Компонент не выполняет запросы самостоятельно — повторная попытка реализуется через `onRetry` в родительском компоненте.
- Компонент не определяет тип ошибки и не формирует тексты автоматически.
- Состояние загрузки контролируется родительским компонентом через `isLoading`.
- Ссылка на поддержку отображается только при передаче `supportUrl`.
- Компонент не заменяет обработку ошибок на уровне React Query или API.