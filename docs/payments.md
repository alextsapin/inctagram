# Подписки и платежи

Слой данных платного аккаунта поддерживает Stripe и ЮКассу и сейчас работает
на моках. Для интеграции с backend подтверждены путь отмены подписки без ID
и поле `checkoutUrl` в ответе `createCheckout`. Остальные детали DTO и событий
нужно сверить с backend перед переключением на реальные запросы.

## Где что лежит

| Что                             | Где                                                  |
| ------------------------------- | ---------------------------------------------------- |
| Типы подписки, тарифов и оплаты | `src/entities/subscription/model/types.ts`           |
| Форма SSE-события               | `src/entities/subscription/model/events.ts`          |
| Каталог тарифов                 | `src/entities/subscription/api/plansApi.ts`          |
| Способы оплаты                  | `src/entities/subscription/api/paymentMethodsApi.ts` |
| Запросы подписки и checkout     | `src/entities/subscription/api/subscriptionApi.ts`   |
| Моки подписки                   | `src/entities/subscription/api/mocks.ts`             |
| Общее состояние моков биллинга  | `src/shared/api/mocks/billing.ts`                    |
| Ключи запросов                  | `src/entities/subscription/api/queryKeys.ts`         |
| Хуки подписки                   | `src/entities/subscription/model/use*.ts`            |
| Типы платежей                   | `src/entities/payment/model/types.ts`                |
| Запрос истории платежей         | `src/entities/payment/api/paymentApi.ts`             |
| Моки платежей                   | `src/entities/payment/api/mocks.ts`                  |
| Хук истории платежей            | `src/entities/payment/model/useMyPayments.ts`        |
| Формат даты `dd.MM.yyyy`        | `formatNumericDate` в `src/shared/lib/formatDate.ts` |

Публичный API слайсов — только через `@/entities/subscription` и
`@/entities/payment`.

## Каталог тарифов

`Plan`:

| Поле               | Тип                          | Что это                                      |
| ------------------ | ---------------------------- | -------------------------------------------- |
| `id`               | `string`                     | Идентификатор тарифа                         |
| `subscriptionType` | `DAILY \| WEEKLY \| MONTHLY` | Категория тарифа                             |
| `durationDays`     | `number`                     | Длительность тарифа в днях — свойство тарифа |
| `price`            | `number`                     | Цена                                         |
| `currency`         | `string`                     | Валюта                                       |

Демо-каталог (`MOCK_PLANS` в `src/shared/api/mocks/billing.ts`): $10/1 день,
$50/7 дней, $100/месяц. Цены живут только в моковом каталоге, в рабочей
логике их нет.

`usePlans()` — обычный `useQuery` с ключом `planQueryKeys.list()`.

## Способы оплаты

`PaymentMethod`:

| Поле       | Тип                  | Что это                                 |
| ---------- | -------------------- | --------------------------------------- |
| `id`       | `string`             | Опаковый id каталога, например `stripe` |
| `provider` | `STRIPE \| YOOKASSA` | Платёжная система                       |
| `name`     | `string`             | Отображаемое имя: `Stripe`, `ЮКасса`    |

`getPaymentMethods(planId?)` и `usePaymentMethods(planId?)` принимают
необязательный `planId`: документ допускает зависимость методов от тарифа
(«с параметром тарифа при необходимости»), но не описывает её. `planId`
входит в ключ `paymentMethodQueryKeys.byPlan(planId)`.

## Текущая подписка

У пользователя может действовать только одна подписка. В моках отменённая
подписка сохраняет доступ до `endsAt`, после чего покупка снова доступна.

`CurrentSubscription`:

| Поле            | Тип                   | Что это                                                   |
| --------------- | --------------------- | --------------------------------------------------------- |
| `id`            | `string`              | Идентификатор подписки                                    |
| `planId`        | `string`              | Название тарифа UI берёт из каталога (`usePlans`) по `id` |
| `status`        | `ACTIVE \| CANCELLED` | Статус                                                    |
| `startsAt`      | `string`              | Начало, ISO 8601                                          |
| `endsAt`        | `string`              | Окончание, ISO 8601                                       |
| `nextPaymentAt` | `string \| null`      | Следующее списание; `null` при `CANCELLED`                |
| `canCancel`     | `boolean`             | Приходит с бэкенда, фронт не вычисляет                    |

`CurrentSubscriptionResponse`:

| Поле           | Тип                           | Что это                                                               |
| -------------- | ----------------------------- | --------------------------------------------------------------------- |
| `subscription` | `CurrentSubscription \| null` | Подписка или `null`                                                   |
| `canPurchase`  | `boolean`                     | Самостоятельный флаг доступности покупки, который UI читает из ответа |

`useCurrentSubscription()` — `useQuery` с ключом
`subscriptionQueryKeys.current()`.

## Отмена подписки

-   `subscriptionApi.cancelSubscription()` отправляет `POST /api/v1/billing/subscription/cancel` без ID и тела запроса.
-   `CurrentSubscription` получает `subscription: CurrentSubscription` и `plan?: Plan` из `AccountManagement`. Название тарифа даёт `formatSubscriptionType(plan.subscriptionType)`. При отсутствии тарифа показывается `subscription.planId`.
-   Кнопка доступна при `canCancel`. Хук `useCancelCurrentSubscription` проверяет наличие незавершённой мутации пользователя в кеше TanStack Query. Повторное подтверждение и возврат на вкладку не создают второй запрос. При ошибке POST доступны Alert и ручной повтор.

Обработчик `onSuccess` в конфигурации `useCancelSubscription` инвалидирует
`subscriptionQueryKeys.current()` и перечитывает подписку даже после ухода
со страницы. Фича через тот же обработчик инвалидирует `profileQueryKeys.own()`
и `profileQueryKeys.detail(username)`. Активные профили обновляются сразу,
остальные при следующем открытии. Для SSR вызывается `router.refresh()`.
При смене сессии сигнал биллинга останавливает обновление профилей.
Ошибка синхронизации не меняет результат отмены и не повторяет POST.

Текущий контракт `/me` содержит только `userId`, `username` и `email`.
Отмена не меняет эти поля и не создаёт платёж, поэтому кеш `/me`
и история платежей сохраняются. Доступность новой покупки определяет `canPurchase`.

Мок возвращает ошибку `Subscription cannot be cancelled`, если подписки нет,
срок истёк или `canCancel` запрещает отмену. Успешная отмена выставляет
`CANCELLED` и `nextPaymentAt: null`, сохраняя оплаченный период до `endsAt`.
Повторная отмена до истечения периода идемпотентна.

Модульные проверки входят в `pnpm test:billing`. После `pnpm build` укажите
путь к Chromium в `LAYOUT_CHROMIUM_PATH` и запустите
`node --test tests/current-subscription-browser.test.mjs`. Тест проверяет
в том числе обновление обоих профилей при навигации и изоляцию сессий.

## Checkout

`CreateCheckoutDto` передаёт `planId` и `paymentMethodId`. Сумму реального
платежа определяет backend.

`CheckoutResponse`:

| Поле          | Тип      | Что это                                                        |
| ------------- | -------- | -------------------------------------------------------------- |
| `checkoutId`  | `string` | Рабочее поле для сверки платежа, ожидает подтверждения backend |
| `checkoutUrl` | `string` | Подтверждённое поле со ссылкой на оплату                       |

`isMockCheckoutUrl(checkoutUrl)` проверяет адрес на основе `checkoutUrl` и
`USE_MOCKS`. Мок возвращает `{ checkoutId, checkoutUrl: '/mock-checkout/...' }`.

Мок разрешает только один `PENDING` checkout в сессии и проверяет
`canPurchase`, тариф и метод оплаты. Каждый checkout получает случайный ID
и снимок параметров покупки с ID и категорией тарифа, длительностью, ценой,
валютой, ID метода и провайдером. Подписка и платёж создаются из снимка, в том
числе если тариф или метод успели изменить либо удалить.

Checkout начинается в `PENDING` и переходит в `PAID` или `FAILED`. Таймер и
ручная сверка используют одну операцию завершения. При успехе финальный статус,
подписка и платёж сохраняются вместе. Повторная сверка возвращает сохранённый
статус. После `FAILED` можно повторить покупку при выполнении остальных условий.

## Сверка статуса оплаты

`useCheckoutStatus(checkoutId)` использует `staleTime: 0` и обновляет статус
при открытии экрана, возвращении на вкладку и восстановлении соединения.
Для кнопки повторной сверки используется `refetch()` из результата хука.
Без `checkoutId` запрос отключён. Постоянный polling отключён, а длительный
`PENDING` означает, что платёж всё ещё обрабатывается.

`subscriptionApi.getCheckoutStatus(checkoutId, signal)` принимает
`AbortSignal` в обоих режимах. В моках отмена прерывает запрос статуса и
освобождает таймер его сетевой задержки. Моковый платёж продолжает обработку.

## Платёжный интерфейс

BLD-172 реализует выбор способа оплаты, подтверждение, создание checkout, безопасный переход, результат и возврат, сверку статуса, восстановление, обновление кеша и очистку сессии. Корневой `PaymentProvider` ведёт оплату под `QueryProvider`, в том числе при навигации. Каркас Account Management относится к BLD-185. BLD-171 подключает каталог и подписку к API BLD-174 и ограничивает покупку флагом `canPurchase`.

В Account Management `PaymentButtons` получает выбранный `plan: Plan` и `preferredMethod?: string` в существующем блоке доступной покупки. Изменение существенных условий тарифа сбрасывает согласие. `PaymentResult` расположен вне `renderContent()` и доступен независимо от состояния загрузки или типа аккаунта. `onBack(planId, methodId)` восстанавливает Business и допустимый выбор. При исчезновении тарифа действует fallback BLD-171 на первый доступный. Детали интеграции и переход на реальный транспорт описаны в [README платёжной фичи](../src/features/manage-subscription/README.md).

POST checkout блокирует повторную покупку до достоверного результата. Явный отказ до создания сессии и подтверждённое отсутствие checkout при сверке позволяют повторить попытку. При потере ответа или отсутствии checkoutId интерфейс сохраняет контекст. В моках сверка использует локальный ID попытки. Реальному backend ещё предстоит определить семантику ошибок, поиск checkout и контракт идемпотентности.

Logout, guest, unauthorized и смена пользователя используют общую очистку локальной платёжной сессии. Она освобождает таймеры и подписчиков моков и отменяет операции прежнего пользователя. Временный api-error сохраняет данные для восстановления.

## Имитация SSE для BLD-172

`subscribeToMockBillingEvents(listener)` экспортируется из
`@/entities/subscription` и возвращает функцию отписки. Обработчик получает
одно событие `BillingEvent` с типом `payment.status.changed` и финальным
статусом после записи результата. Отписка освобождает обработчик. Logout
освобождает все обработчики и останавливает таймеры сессии.

```tsx
import { useEffect } from 'react';

import { subscribeToMockBillingEvents, useCheckoutStatus } from '@/entities/subscription';

function useBillingCheckout(checkoutId: string | null) {
    const checkout = useCheckoutStatus(checkoutId);
    const { refetch } = checkout;

    useEffect(() => {
        if (!checkoutId) return undefined;

        return subscribeToMockBillingEvents(event => {
            if (event.checkoutId === checkoutId) void refetch();
        });
    }, [checkoutId, refetch]);

    return checkout;
}
```

При повторном открытии страницы подписка на события возобновляет обработку
сохранённых `PENDING` checkout. Запрос статуса также восстанавливает
обработку и возвращает результат уже завершившегося платежа. Пропущенные
события восстанавливаются сверкой статуса. После подтверждения `PAID`
BLD-172 обновляет подписку, историю, собственный профиль и /me.

Форма `BillingEvent` предварительная. Для backend подтверждён адрес
`GET /api/v1/billing/events`. Реальный транспорт, авторизация и reconnect
относятся к BLD-172.

## История платежей

`Payment`:

| Поле                 | Тип                          | Что это                                       |
| -------------------- | ---------------------------- | --------------------------------------------- |
| `id`                 | `string`                     | Идентификатор платежа                         |
| `paidAt`             | `string`                     | Дата оплаты, ISO 8601                         |
| `subscriptionEndsAt` | `string`                     | Окончание оплаченной подписки, ISO 8601       |
| `price`              | `number`                     | Сумма                                         |
| `currency`           | `string`                     | Валюта                                        |
| `subscriptionType`   | `DAILY \| WEEKLY \| MONTHLY` | Замороженная категория, не ссылка на `planId` |
| `paymentType`        | `STRIPE \| YOOKASSA`         | Способ оплаты                                 |

`useMyPayments(page, pageSize)` — история платежей с
`placeholderData: keepPreviousData`, чтобы таблица не мигала при смене
страницы. Пагинация, ключи и `formatNumericDate` не менялись.

### Отображение истории

При подключении истории платежей в интерфейсе можно использовать общий компонент [`Table`](../src/shared/ui/table/README.md), импортируя его через публичный API:

```tsx
import { Table, type TableColumn } from '@/shared/ui/table';
```

Для строк типа `Payment` столбцы могут отображать дату оплаты (`paidAt`), окончание подписки (`subscriptionEndsAt`), сумму и валюту (`price`, `currency`), тип подписки (`subscriptionType`) и способ оплаты (`paymentType`). Даты форматируются через `formatNumericDate`, а уникальный ключ строки берётся из `Payment.id`.

Результат `useMyPayments(page, pageSize)` передаётся в `rows`, состояние загрузки — в `isLoading`, а `emptyText` задаёт сообщение для пустой истории. Пагинация остаётся ответственностью страницы и хука `useMyPayments`: компонент `Table` её не реализует. Подробное описание пропсов, состояний и примера использования находится в [README таблицы](../src/shared/ui/table/README.md).

## Моки

В начале `subscriptionApi.ts`, `plansApi.ts`, `paymentMethodsApi.ts` и
`paymentApi.ts` стоит `const USE_MOCKS = true;`. Пока флаг включён, функции не
ходят в сеть, а вызывают `mocks.ts` с задержкой 400 мс (имитация сети).

Общее состояние моков (подписка, каталоги, checkout'ы, платежи) лежит в
`src/shared/api/mocks/billing.ts`. Это внутренняя деталь реализации: модуль не
входит в публичный API `@/shared/api`, экраны его не используют. Обе сущности
(`entities/subscription` и `entities/payment`) обращаются к нему, поэтому
успешная оплата создаёт подписку и запись платежа вместе, в одном месте кода,
и сущности не импортируют внутренности друг друга.

Переключатели в `src/shared/api/mocks/billing.ts`:

-   `MOCK_HAS_SUBSCRIPTION` — есть ли подписка в начальном состоянии;
-   `MOCK_HAS_PLANS` — есть ли каталог тарифов (`false` — пустой каталог);
-   `MOCK_HAS_PAYMENT_METHODS` — есть ли способы оплаты (`false` — пустой список);
-   `MOCK_HAS_PAYMENTS` — `false` даёт пустую историю.

Переключатели в `src/entities/subscription/api/mocks.ts`:

-   `MOCK_PAYMENT_SUCCEEDS` задаёт исход новых checkout. При `false` они
    переходят из `PENDING` в `FAILED` после завершения обработки.
-   `MOCK_CANCEL_SUBSCRIPTION_FAILS` — `true` заставляет отмену бросать ошибку
    (для проверки отката UI).

Состояние хранится в `sessionStorage` под ключами `inctagram:billing:*`. При
недоступности хранилища текущая вкладка использует память. Logout отменяет
запущенные операции через сигнал сессии до чтения или записи, удаляет ключи
биллинга и очищает QueryClient и Access Token. Остальные ключи
`sessionStorage` остаются доступными.

Мок слушает сигналы сессии и запроса, снимает обработчики при отмене или
завершении задержки и повторно проверяет сигналы перед операцией. Это сохраняет
`AbortError` и изоляцию сессий в браузерах без `AbortSignal.any()`.

При переходе со старой версии сохраняются подписка, история и статус
оплаченных checkout. У ранее созданного незавершённого checkout нет
исходного снимка покупки, поэтому мок завершает его с `FAILED` и разрешает
создать новый.

### Сценарии моков

-   без подписки (`MOCK_HAS_SUBSCRIPTION = false`);
-   действующая подписка;
-   отмена успешна / ошибка (`MOCK_CANCEL_SUBSCRIPTION_FAILS`);
-   обработка платежа `PENDING` в течение `MOCK_PAYMENT_PROCESSING_MS`;
-   `PAID` / `FAILED` (`MOCK_PAYMENT_SUCCEEDS`);
-   пустая история (`MOCK_HAS_PAYMENTS = false`);
-   пустой каталог тарифов (`MOCK_HAS_PLANS = false`);
-   отсутствие способов оплаты (`MOCK_HAS_PAYMENT_METHODS = false`);
-   истечение подписки по `endsAt`: при чтении `subscription: null`,
    `canPurchase: true`;
-   повторная оплата другого тарифа после истечения не портит историю.

В моках `canPurchase` становится `true` после окончания оплаченного
периода. Ограничение параллельных checkout проверяется при создании платежа.
Демонстрационная история содержит примеры USD/Stripe и RUB/ЮКасса. Запись
нового платежа содержит сумму и валюту из снимка checkout.

### Как перейти на реальный бэкенд

1. Поставить `USE_MOCKS = false` в `subscriptionApi.ts`, `plansApi.ts`,
   `paymentMethodsApi.ts` и `paymentApi.ts`.
2. Проверить пути, DTO и формат событий по Swagger и согласовать открытые вопросы.
3. После перехода удалить моки, имитацию SSE и вызов `clearBillingMocks()`.

## Регрессионные тесты

```bash
pnpm install --frozen-lockfile
pnpm test:billing
pnpm build
pnpm test:payment
```

Тесты используют встроенный `node:test`, управляемое время и память вместо
браузерного хранилища. Они проверяют публичные API подписки и истории,
восстановление checkout, события и изоляцию сессий без запуска backend.
Отдельные модульные тесты удаляют `AbortSignal.any` и проверяют отмену запроса,
очистку сессии, отсутствие запоздалой записи и повторный вход.

При заданном `LAYOUT_CHROMIUM_PATH` браузерный тест удаляет `AbortSignal.any`
до загрузки страниц `/`, `/sign-in` и `/feed` в production-сборке. Создание
checkout, восстановление, сверка, отмена и очистка проверяются в Account
Management. Изолированный стенд проверяет оформление пустого списка способов
оплаты. Все 17 сквозных сценариев `tests/payment-browser.test.mjs` входят
в стандартный запуск `pnpm test:payment`.

## Открытые вопросы

-   **Отмена**: немедленно или в конце периода доступ? Возвраты? Когда
    разрешена покупка другого тарифа? (путь/сигнатура сами по себе
    подтверждены — вопрос только в бизнес-правиле после отмены)
-   **Каталог и валюта**: идентификаторы тарифов, период, денежные единицы
    (minor units или decimal); провайдеры на пользователя или на тариф.
-   **Checkout**: ПОДТВЕРЖДЕНО — `checkoutUrl`, путь
    `POST /api/v1/billing/checkout`; ОТКРЫТО — входит ли `checkoutId` в тот же
    ответ, формат возврата, идемпотентность, допустимые HTTPS origins,
    email-подтверждение.
-   **SSE**: ПОДТВЕРЖДЁН адрес `GET /api/v1/billing/events`; ОТКРЫТО —
    авторизация (Bearer не работает в нативном `EventSource`), полный набор
    типов событий, reconnect, влияние на токен и `accountType`.
-   **Готовность** Billing API, тестовых оплат Stripe/ЮKassa, ответственные QA.
