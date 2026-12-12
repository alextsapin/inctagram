# Подписки и платежи

Платный аккаунт (Stripe/ЮКасса). Бэкенд эндпоинтов `/api/v1/billing` ещё не
добавил, поэтому весь data-layer работает на моках. UI в этой задаче нет:
экраны выбора тарифа, оплаты, текущей подписки и истории платежей используют
готовые типы, функции и хуки.

Контракт — согласованный документ Sprint 06 плюс два пункта, подтверждённые
напрямую с бэкенд-лидом: путь отмены подписки без `id` в URL и поле
`checkoutUrl` в ответе `createCheckout`. Остальные места, помеченные в
документе как «проект, а не утверждённые endpoints», в коде отмечены
комментарием `ЧЕРНОВИК` и перечислены в разделе «Открытые вопросы».

## Где что лежит

| Что | Где |
| --- | --- |
| Типы подписки, тарифов и оплаты | `src/entities/subscription/model/types.ts` |
| Форма SSE-события | `src/entities/subscription/model/events.ts` |
| Каталог тарифов | `src/entities/subscription/api/plansApi.ts` |
| Способы оплаты | `src/entities/subscription/api/paymentMethodsApi.ts` |
| Запросы подписки и checkout | `src/entities/subscription/api/subscriptionApi.ts` |
| Моки подписки | `src/entities/subscription/api/mocks.ts` |
| Общее состояние моков биллинга | `src/shared/api/mocks/billing.ts` |
| Ключи запросов | `src/entities/subscription/api/queryKeys.ts` |
| Хуки подписки | `src/entities/subscription/model/use*.ts` |
| Типы платежей | `src/entities/payment/model/types.ts` |
| Запрос истории платежей | `src/entities/payment/api/paymentApi.ts` |
| Моки платежей | `src/entities/payment/api/mocks.ts` |
| Хук истории платежей | `src/entities/payment/model/useMyPayments.ts` |
| Формат даты `dd.MM.yyyy` | `formatNumericDate` в `src/shared/lib/formatDate.ts` |

Публичный API слайсов — только через `@/entities/subscription` и
`@/entities/payment`.

## Каталог тарифов

`Plan`:

| Поле | Тип | Что это |
| --- | --- | --- |
| `id` | `string` | Идентификатор тарифа |
| `subscriptionType` | `DAILY \| WEEKLY \| MONTHLY` | Категория тарифа |
| `durationDays` | `number` | Длительность тарифа в днях — свойство тарифа |
| `price` | `number` | Цена |
| `currency` | `string` | Валюта |

Демо-каталог (`MOCK_PLANS` в `src/shared/api/mocks/billing.ts`): $10/1 день,
$50/7 дней, $100/месяц. Цены живут только в моковом каталоге, в рабочей
логике их нет.

`usePlans()` — обычный `useQuery` с ключом `planQueryKeys.list()`.

## Способы оплаты

`PaymentMethod`:

| Поле | Тип | Что это |
| --- | --- | --- |
| `id` | `string` | Опаковый id каталога, например `stripe` |
| `provider` | `STRIPE \| YOOKASSA` | Платёжная система |
| `name` | `string` | Отображаемое имя: `Stripe`, `ЮКасса` |

`getPaymentMethods(planId?)` и `usePaymentMethods(planId?)` принимают
необязательный `planId`: документ допускает зависимость методов от тарифа
(«с параметром тарифа при необходимости»), но не описывает её. `planId`
входит в ключ `paymentMethodQueryKeys.byPlan(planId)`.

PayPal в контракте не участвует — заменён на `YOOKASSA`. Список платёжных
систем в бизнес-логике не хардкодится: он есть только в моковом каталоге.

## Текущая подписка

Подписка всегда одна — накопления подписок и модели «старт новой от `endsAt`
предыдущей» больше нет.

`CurrentSubscription`:

| Поле | Тип | Что это |
| --- | --- | --- |
| `id` | `string` | Идентификатор подписки |
| `planId` | `string` | Название тарифа UI берёт из каталога (`usePlans`) по `id` |
| `status` | `ACTIVE \| CANCELLED` | Статус |
| `startsAt` | `string` | Начало, ISO 8601 |
| `endsAt` | `string` | Окончание, ISO 8601 |
| `nextPaymentAt` | `string \| null` | Следующее списание; `null` при `CANCELLED` |
| `canCancel` | `boolean` | Приходит с бэкенда, фронт не вычисляет |

`CurrentSubscriptionResponse`:

| Поле | Тип | Что это |
| --- | --- | --- |
| `subscription` | `CurrentSubscription \| null` | Подписка или `null` |
| `canPurchase` | `boolean` | Независимый флаг backend, не выводится из `status` |

`useCurrentSubscription()` — `useQuery` с ключом
`subscriptionQueryKeys.current()`.

## Отмена подписки

ПОДТВЕРЖДЕНО: путь без `id` в URL, сигнатура без аргументов.

- `subscriptionApi.cancelSubscription()` — `POST /api/v1/billing/subscription/cancel`;
- `useCancelSubscription()` — мутация без аргументов, в `onSuccess`
  инвалидирует `subscriptionQueryKeys.current()`.

Мок `cancelMockSubscription()` читает состояние через
`readSubscriptionState()` (не `readOrInitSubscription()`): мутация не должна
лениво создавать подписку, которой не было. Если состояния нет или подписки
нет — честная ошибка `Subscription cannot be cancelled`. Повторная отмена
идемпотентна: при `status: CANCELLED` ничего не делает.

ЧЕРНОВИК: при отмене `status → CANCELLED`, `nextPaymentAt → null`, `endsAt`
не меняется (доступ сохраняется до конца оплаченного периода).

## Checkout

`CreateCheckoutDto`: `{ planId, paymentMethodId }`.

`CheckoutResponse`:

| Поле | Тип | Что это |
| --- | --- | --- |
| `checkoutId` | `string` | ЧЕРНОВИК: не показан на диаграмме согласования, нужен для сверки с SSE |
| `checkoutUrl` | `string` | ПОДТВЕРЖДЕНО: именно `checkoutUrl`, не `url` |

`isMockCheckoutUrl(checkoutUrl)` проверяет адрес на основе `checkoutUrl` и
`USE_MOCKS`. Мок возвращает `{ checkoutId, checkoutUrl: '/mock-checkout/...' }`.

`createMockCheckout` проверяет (бросает `Error`, как 409 у бэкенда):
неизвестный `planId`, неизвестный `paymentMethodId`, `canPurchase === false`.

## Сверка статуса оплаты

`useCheckoutStatus(checkoutId)` — простой `useQuery` без polling, без
тайм-аута и без `recheckStatus`. Документ прямо запрещает старый цикл опроса
каждые 2 секунды и трактовку 20 секунд как границы оплаты. Повторная сверка —
новый вызов хука (например, по кнопке Retry).

`AbortSignal` прокидывается и в `subscriptionApi.getCheckoutStatus`, и в
`getMockCheckoutStatus`: мок бросает `DOMException('Aborted', 'AbortError')`,
если signal уже отменён на входе или становится отменён во время имитации
задержки. Это защита от гонки при нескольких ручных Retry подряд.

## SSE-события

`BillingEvent` (`src/entities/subscription/model/events.ts`) — только форма
данных. Адрес `GET /api/v1/billing/events` ПОДТВЕРЖДЁН. Сам транспорт
(`EventSource`, reconnect, cleanup, закрытие при logout) — задача 6.

ЧЕРНОВИК: единственный известный тип события — `payment.status.changed`.

При получении `BillingEvent` нужно вызвать `getCheckoutStatus(event.checkoutId)`
для сверки — не доверять событию вслепую («не активировать Business по данным
клиента»). Если подтверждён `PAID` — инвалидировать
`subscriptionQueryKeys.current()`, `paymentQueryKeys.all`, а также профиль и
токен (это ответственность задач 6/7; `profile` — не наша сущность, функцию
здесь не пишем).

## История платежей

`Payment`:

| Поле | Тип | Что это |
| --- | --- | --- |
| `id` | `string` | Идентификатор платежа |
| `paidAt` | `string` | Дата оплаты, ISO 8601 |
| `subscriptionEndsAt` | `string` | Окончание оплаченной подписки, ISO 8601 |
| `price` | `number` | Сумма |
| `currency` | `string` | Валюта |
| `subscriptionType` | `DAILY \| WEEKLY \| MONTHLY` | Замороженная категория, не ссылка на `planId` |
| `paymentType` | `STRIPE \| YOOKASSA` | Способ оплаты |

`useMyPayments(page, pageSize)` — история платежей с
`placeholderData: keepPreviousData`, чтобы таблица не мигала при смене
страницы. Пагинация, ключи и `formatNumericDate` не менялись.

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

- `MOCK_HAS_SUBSCRIPTION` — есть ли подписка в начальном состоянии;
- `MOCK_HAS_PLANS` — есть ли каталог тарифов (`false` — пустой каталог);
- `MOCK_HAS_PAYMENT_METHODS` — есть ли способы оплаты (`false` — пустой список);
- `MOCK_HAS_PAYMENTS` — `false` даёт пустую историю.

Переключатели в `src/entities/subscription/api/mocks.ts`:

- `MOCK_PAYMENT_SUCCEEDS` — пройдёт ли оплата. `false` — статус всегда `FAILED`;
- `MOCK_CANCEL_SUBSCRIPTION_FAILS` — `true` заставляет отмену бросать ошибку
  (для проверки отката UI).

Начальное состояние создаётся в общих функциях `readOrInitSubscription()`,
`readOrInitPlans()`, `readOrInitPaymentMethods()` и `readOrInitPayments()`. Их
вызывают и запросы, и успешная оплата, поэтому результат не зависит от того,
что сработало раньше. Отдельно есть неинициализирующее чтение
`readSubscriptionState()` — только для мутаций.

Состояние хранится в `sessionStorage` (ключи `inctagram:billing:*`). При выходе
из аккаунта `useLogout` вызывает `clearBillingMocks()`: функция удаляет только
ключи биллинга, остальные данные `sessionStorage` не трогает.

### Сценарии моков

- без подписки (`MOCK_HAS_SUBSCRIPTION = false`);
- действующая подписка;
- отмена успешна / ошибка (`MOCK_CANCEL_SUBSCRIPTION_FAILS`);
- обработка платежа: `PENDING`, ускоренная имитация «5–10 минут»
  (`MOCK_PAYMENT_PROCESSING_MS`);
- `PAID` / `FAILED` (`MOCK_PAYMENT_SUCCEEDS`);
- пустая история (`MOCK_HAS_PAYMENTS = false`);
- пустой каталог тарифов (`MOCK_HAS_PLANS = false`);
- отсутствие способов оплаты (`MOCK_HAS_PAYMENT_METHODS = false`);
- истечение подписки по `endsAt`: при чтении `subscription: null`,
  `canPurchase: true`;
- повторная оплата другого тарифа после истечения не портит историю.

ЧЕРНОВИК: `canPurchase` становится `true` только когда `subscription === null`.
Сама по себе отмена (`status: CANCELLED`, но `endsAt` ещё не наступил) покупку
немедленно не разблокирует.

В стартовой истории 55 платежей смешаны валюты: упрощение для мока —
`STRIPE → USD`, `YOOKASSA → RUB` (не бизнес-правило). При успешной оплате
`getMockCheckoutStatus` находит `Plan` по `checkout.planId` и `PaymentMethod`
по `checkout.paymentMethodId` и использует их `price`/`currency`/
`subscriptionType`/`provider` для записи платежа.

### Как перейти на реальный бэкенд

1. Поставить `USE_MOCKS = false` в `subscriptionApi.ts`, `plansApi.ts`,
   `paymentMethodsApi.ts` и `paymentApi.ts`.
2. Удалить `mocks.ts` в обеих сущностях и `src/shared/api/mocks/billing.ts`.
3. Убрать вызов `clearBillingMocks()` из `useLogout`.
4. Проверить пути и DTO по Swagger, когда бэкенд добавит `/api/v1/billing`.

## Открытые вопросы

- **Отмена**: немедленно или в конце периода доступ? Возвраты? Когда
  разрешена покупка другого тарифа? (путь/сигнатура сами по себе
  подтверждены — вопрос только в бизнес-правиле после отмены)
- **Каталог и валюта**: идентификаторы тарифов, период, денежные единицы
  (minor units или decimal); провайдеры на пользователя или на тариф.
- **Checkout**: ПОДТВЕРЖДЕНО — `checkoutUrl`, путь
  `POST /api/v1/billing/checkout`; ОТКРЫТО — входит ли `checkoutId` в тот же
  ответ, формат возврата, идемпотентность, допустимые HTTPS origins,
  email-подтверждение.
- **SSE**: ПОДТВЕРЖДЁН адрес `GET /api/v1/billing/events`; ОТКРЫТО —
  авторизация (Bearer не работает в нативном `EventSource`), полный набор
  типов событий, reconnect, влияние на токен и `accountType`.
- **Готовность** Billing API, тестовых оплат Stripe/ЮKassa, ответственные QA.
