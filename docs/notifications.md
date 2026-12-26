# Уведомления

Слой данных уведомлений: запросы, хуки и моки. Лежит в `src/entities/notification`
и сейчас работает на моках. Адреса и ответы ниже предложил фронт: в Swagger на
24 декабря 2026 их ещё нет.

## Где что лежит

| Что             | Где                                                   |
| --------------- | ----------------------------------------------------- |
| Типы            | `src/entities/notification/model/types.ts`            |
| Запросы         | `src/entities/notification/api/notificationApi.ts`    |
| Ключи запросов  | `src/entities/notification/api/queryKeys.ts`          |
| Моки            | `src/entities/notification/api/mocks.ts`              |
| Список          | `src/entities/notification/model/useNotifications.ts` |
| Число           | `src/entities/notification/model/useUnreadCount.ts`   |
| «Прочитать все» | `src/entities/notification/model/useMarkAllAsRead.ts` |

Импортируем только из `@/entities/notification`.

## Запросы

| Запрос                                   | Ответ                       | Зачем                                   |
| ---------------------------------------- | --------------------------- | --------------------------------------- |
| `GET /api/v1/notifications?cursor=`      | 200 `{ items, nextCursor }` | Список за 30 дней, новые сверху, по 10  |
| `GET /api/v1/notifications/unread-count` | 200 `{ "count": 3 }`        | Число на колокольчике, за те же 30 дней |
| `PUT /api/v1/notifications/read-all`     | 204 без тела                | Отметить все прочитанными               |

`cursor` необязательный: без него приходит первая страница. Значение берём из
`nextCursor` предыдущего ответа и не разбираем. На последней странице
`nextCursor` равен `null`.

Уведомление:

| Поле        | Тип       | Описание                                  |
| ----------- | --------- | ----------------------------------------- |
| `id`        | `string`  | ID уведомления                            |
| `message`   | `string`  | Готовый текст на английском, пишет бэкенд |
| `isRead`    | `boolean` | Прочитано или нет                         |
| `createdAt` | `string`  | Дата создания в ISO 8601                  |

## Хуки

```tsx
const { data: unreadCount = 0 } = useUnreadCount();
const { notifications, fetchNextPage, hasNextPage } = useNotifications();
const markAllAsRead = useMarkAllAsRead();

markAllAsRead.mutate();
```

-   `useUnreadCount`: число непрочитанных. В `data` сразу число, а не объект.
-   `useNotifications`: все загруженные уведомления одним массивом и флаги загрузки.
    -   `isLoading`: первая загрузка, показать ещё нечего.
    -   `isFetchingNextPage`: грузится следующая страница.
    -   `isFetching`: идёт любая загрузка. В это время следующую страницу не просим.
    -   `isFetchNextPageError`: не загрузилась следующая страница. Уже загруженные
        уведомления остаются.
-   `useMarkAllAsRead`: после успеха заново запрашивает число и сбрасывает список.
    При ошибке ничего не меняет.

Список после «прочитать все» сбрасываем через `resetQueries`. С `invalidateQueries`
окно при следующем открытии сначала показало бы старые метки New.

## События

Новое уведомление придёт по WebSocket событием `notification` без данных. Оно
значит «на сервере что-то изменилось», поэтому число и список перечитываем:

```ts
queryClient.invalidateQueries({ queryKey: notificationQueryKeys.all });
```

Подписки на событие в проекте пока нет, она появится в задаче «WebSocket: мок
сокета и хук».

## Моки

В `notificationApi.ts` стоит `const USE_MOCKS = true;`. Пока он включён, запросы не
уходят в сеть, а берут данные из `mocks.ts` с задержкой 400 мс: 25 уведомлений, по
одному в день, первые три не прочитаны. Данные лежат в памяти вкладки и возвращаются
в начальное состояние после перезагрузки страницы и после выхода из аккаунта. При
выходе их сбрасывает `clearNotificationMocks()` в `useLogout`, чтобы следующий
пользователь не увидел чужие уведомления.

Как проверить другие состояния (перед коммитом вернуть обратно):

-   Пустой список: `MOCK_COUNT = 0` в `mocks.ts`.
-   Ошибка: временно бросить её в `getMockNotifications`. Для ошибки следующей
    страницы бросать, только когда `cursor` не `null`. Ошибка появится примерно через
    9 секунд: TanStack Query сначала сам повторит запрос три раза.

### Как перейти на настоящий бэкенд

1. Сверить адреса, поля и ошибки со Swagger. Если что-то отличается, поправить типы
   и `notificationApi.ts`.
2. Поставить `USE_MOCKS = false` в `notificationApi.ts`.
3. `mocks.ts` и `clearNotificationMocks` вместе с вызовом в `useLogout` удалить, только
   когда и сокет станет настоящим: мок сокета тоже работает с этими данными.
