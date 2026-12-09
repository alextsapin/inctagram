# Подписки и платежи

Платный аккаунт (Stripe/PayPal). Бэкенд эндпоинтов `/api/v1/billing` ещё не
добавил, поэтому весь data-layer работает на моках. UI в этой задаче нет:
экраны выбора тарифа, оплаты, текущей подписки и истории платежей используют
готовые типы, функции и хуки.

## Где что лежит

| Что | Где |
| --- | --- |
| Тарифы (`SUBSCRIPTION_PLANS`, `getSubscriptionPlan`) | `src/entities/subscription/model/plans.ts` |
| Типы подписки и оплаты | `src/entities/subscription/model/types.ts` |
| Запросы подписки | `src/entities/subscription/api/subscriptionApi.ts` |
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

## Тарифы

| Тип | Цена | Подпись |
| --- | --- | --- |
| `DAILY` | $10 | `$10 per 1 Day` |
| `WEEKLY` | $50 | `$50 per 7 Days` |
| `MONTHLY` | $100 | `$100 per month` |

`SUBSCRIPTION_PLANS` — массив в порядке показа на экране выбора.
`getSubscriptionPlan(type)` возвращает тариф по типу (для текущей подписки и
истории платежей).

## Как устроена оплата

1. Экран выбора тарифа вызывает `useCreateCheckout().mutate({ subscriptionType, paymentType })`.
   Мутация возвращает `{ url }` — ссылку на страницу оплаты Stripe/PayPal.
2. Экран оплаты проверяет `url` через `isMockCheckoutUrl(url)`. Если `true`,
   внешнего редиректа нет: экран сразу переходит к опросу статуса, как будто
   возврат со Stripe уже произошёл. Иначе — обычный редирект по `url`.
   После возврата у экрана есть `checkoutId`.
3. `useCheckoutStatus(checkoutId)` опрашивает статус раз в 2 секунды, пока он
   `PENDING`. Через 20 секунд опрос прекращается и выставляется `isTimedOut`.
   Ошибки не ретраятся (`retry: false`). Тайм-аут не значит, что платёж не
   прошёл: `recheckStatus()` из результата хука запускает новую попытку для
   того же `checkoutId` и новый 20-секундный цикл.
4. Когда статус стал `PAID`, экран возврата инвалидирует
   `subscriptionQueryKeys.current()` и `paymentQueryKeys.all`: подтягиваются
   новая подписка и новая запись в истории платежей. `FAILED` — показываем
   ошибку оплаты.

## Запросы

`subscriptionApi`:

- `getCurrentSubscriptions()` — `GET /api/v1/billing/subscription`, возвращает
  `{ items: CurrentSubscription[], autoRenewal: boolean }`. `autoRenewal` один
  на весь ответ; пустой `items` — активной подписки нет;
- `updateAutoRenewal(autoRenewal)` — `PUT /api/v1/billing/subscription`,
  тело `{ autoRenewal }`, ответ 204;
- `createCheckout({ subscriptionType, paymentType })` — `POST /api/v1/billing/checkout`,
  возвращает `{ url }`;
- `getCheckoutStatus(checkoutId)` — `GET /api/v1/billing/checkout/{checkoutId}`,
  возвращает `PENDING | PAID | FAILED`.

`paymentApi`:

- `getMyPayments({ page, pageSize })` — `GET /api/v1/billing/payments`,
  возвращает `{ items, page, pageSize, pagesCount, totalCount }`. Нумерация
  страниц — с 1, `pagesCount` — общее число страниц при текущем `pageSize`.

## Типы

`CurrentSubscription`:

| Поле | Тип | Что это |
| --- | --- | --- |
| `id` | `string` | Идентификатор подписки |
| `subscriptionType` | `DAILY \| WEEKLY \| MONTHLY` | Тариф |
| `startsAt` | `string` | Начало подписки, ISO 8601 |
| `endsAt` | `string` | Окончание подписки, ISO 8601 |
| `nextPaymentAt` | `string \| null` | Следующее списание; `null` — автопродление выключено |

`Payment`:

| Поле | Тип | Что это |
| --- | --- | --- |
| `id` | `string` | Идентификатор платежа |
| `paidAt` | `string` | Дата оплаты, ISO 8601 |
| `subscriptionEndsAt` | `string` | Окончание оплаченной подписки, ISO 8601 |
| `price` | `number` | Сумма в долларах США |
| `subscriptionType` | `DAILY \| WEEKLY \| MONTHLY` | Тариф |
| `paymentType` | `STRIPE \| PAYPAL` | Способ оплаты |

## Хуки

- `useCurrentSubscriptions()` — текущие подписки и флаг автопродления;
- `useUpdateAutoRenewal()` — переключение автопродления. В `onSuccess`
  возвращает промис `invalidateQueries`, поэтому мутация завершается только
  после перезапроса данных и чекбокс не мигает;
- `useCreateCheckout()` — создание платёжной сессии. Кэш не инвалидирует:
  в момент успеха подписка ещё не изменилась, инвалидация нужна по факту
  статуса `PAID` на экране возврата;
- `useCheckoutStatus(checkoutId)` — polling статуса оплаты, `isTimedOut` и
  `recheckStatus()` в результате. Опрос идёт только пока статус `PENDING` и
  запрос не упал; при ошибке, `PAID` или `FAILED` таймер 20 секунд
  останавливается сразу, а выполняющийся запрос отменяется через `AbortSignal`;
- `useMyPayments(page, pageSize)` — история платежей с
  `placeholderData: keepPreviousData`, чтобы таблица не мигала при смене
  страницы.

## Моки

В начале `subscriptionApi.ts` и `paymentApi.ts` стоит `const USE_MOCKS = true;`.
Пока флаг включён, функции не ходят в сеть, а вызывают `mocks.ts` с задержкой
400 мс (имитация сети).

Общее состояние моков (подписки, checkout'ы, платежи) лежит в
`src/shared/api/mocks/billing.ts`. Это внутренняя деталь реализации: модуль не
входит в публичный API `@/shared/api`, экраны его не используют. Обе сущности
(`entities/subscription` и `entities/payment`) обращаются к нему, поэтому
успешная оплата создаёт подписку и запись платежа вместе, в одном месте кода,
несколькими последовательными операциями записи в `sessionStorage` (это не
транзакция в строгом смысле), и сущности не импортируют внутренности друг
друга.

Переключатели в `src/shared/api/mocks/billing.ts`:

- `MOCK_HAS_ACTIVE_SUBSCRIPTION` — есть ли активная подписка. `false` —
  `getCurrentSubscriptions()` вернёт `{ items: [], autoRenewal: false }`;
- `MOCK_HAS_PAYMENTS` — `false` даёт пустую историю:
  `{ items: [], page, pageSize, pagesCount: 0, totalCount: 0 }`.

Переключатели в `src/entities/subscription/api/mocks.ts`:

- `MOCK_PAYMENT_SUCCEEDS` — пройдёт ли оплата. `false` — статус всегда `FAILED`;
- `MOCK_AUTO_RENEWAL_UPDATE_FAILS` — `true` заставляет
  `updateAutoRenewal` бросать ошибку (для проверки отката чекбокса).

`MOCK_HAS_PAYMENTS` реэкспортируется из `src/entities/payment/api/mocks.ts`,
поэтому прежний импорт продолжает работать.

Начальное состояние и подписок, и платежей создаётся в общих функциях
`readOrInitSubscriptions()` и `readOrInitPayments(getPrice)`. Их вызывают и
запросы (`getCurrentSubscriptions`, `getMyPayments`), и успешная оплата,
поэтому результат не зависит от того, что сработало раньше — открыл ли
пользователь «My payments»/экран подписки до покупки или нет. При
`MOCK_HAS_PAYMENTS = false` история начинается с нуля и растёт на одну запись
за каждую покупку: 0 → 1 → 2.

Состояние хранится в `sessionStorage` (ключи `inctagram:billing:*`), поэтому
«подписка появилась после оплаты» и переключение автопродления не теряются
между рендерами и переходами в одной сессии вкладки. Очистить состояние —
закрыть вкладку или удалить ключи в DevTools.

При выходе из аккаунта `useLogout` вызывает `clearBillingMocks()` из
`src/shared/api/mocks/billing.ts`. Функция удаляет только ключи биллинга
(`inctagram:billing:*`), остальные данные `sessionStorage` не трогает, поэтому
следующий пользователь в этой вкладке не увидит чужую подписку и платежи.

Мок поддерживает несколько подписок одновременно (UC-3, покупка следующей
подписки поверх действующей). Если `items` уже не пуст, новая подписка
добавляется в конец списка и начинается с `endsAt` последней существующей,
а не с текущего момента. `nextPaymentAt` заполнен только у последней подписки
в списке: подписка «наперёд» сама не продлевается. Успешная оплата всегда
включает автопродление (`autoRenewal: true`), потому что в Create payment есть
обязательный чекбокс «I agree».

`getMyPayments` отдаёт 55 платежей — 6 страниц по 10 (`pagesCount: 6` при
`pageSize: 10`). Цена в моке берётся из
`getSubscriptionPlan(subscriptionType).price`, отдельной таблицы цен нет.

Успешная оплата добавляет запись в историю платежей: `paidAt` — момент оплаты,
`subscriptionEndsAt` — `endsAt` созданной подписки (берётся готовое значение,
чтобы даты не разошлись), `price` — цена тарифа, `paymentType` — способ оплаты
из checkout. Новый платёж встаёт в начало списка, `totalCount` и `pagesCount`
пересчитываются при следующем запросе. Повторный опрос статуса `PAID` ничего не
дублирует: флаг `paid` на checkout.

### Симметрия инициализации: покупка до первого запроса подписки

Начальное состояние подписок создаётся в `readOrInitSubscriptions()`, поэтому
покупка до первого вызова `getCurrentSubscriptions()` не теряет демо-подписку:
оплата читает состояние через ту же функцию. Отдельного расхождения между
двумя путями чтения нет.

## Моковый checkout и экран оплаты (задача 6)

`createCheckout` в моке возвращает `url` вида `/mock-checkout/{checkoutId}`.
Реальной страницы оплаты нет.

Экран оплаты должен вызывать `isMockCheckoutUrl(url)` из
`@/entities/subscription` **до** проверки `isCheckoutUrl` и
`window.location.assign`:

```ts
if (isMockCheckoutUrl(url)) {
    // внешнего редиректа нет: сразу опрашиваем статус checkout,
    // как будто редирект и возврат со Stripe уже произошли
} else if (isCheckoutUrl(url)) {
    window.location.assign(url);
} else {
    // адрес не входит в список разрешённых — ошибка
}
```

`isMockCheckoutUrl` возвращает `true` только при `USE_MOCKS === true` и
префиксе `/mock-checkout/`. После отключения моков контракт экрана менять не
нужно: функция начнёт возвращать `false`, и сработает обычная ветка с
`isCheckoutUrl`.

### Как перейти на реальный бэкенд

1. Поставить `USE_MOCKS = false` в `subscriptionApi.ts` и `paymentApi.ts`.
2. Удалить `mocks.ts` в обеих сущностях и `src/shared/api/mocks/billing.ts`.
3. Убрать вызов `clearBillingMocks()` из `useLogout`.
4. Проверить пути и DTO по Swagger, когда бэкенд добавит `/api/v1/billing`.

`isMockCheckoutUrl` при `USE_MOCKS = false` всегда возвращает `false`, поэтому
экран оплаты (задача 6) правок не требует.

Экраны при этом не меняются: сигнатуры функций и хуков остаются прежними.
