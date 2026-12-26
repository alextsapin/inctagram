# Развёртывание production

Автоматическая сборка и деплой Inctagram на основной домен
<https://blackdragonmedia.info>. Устроено так же, как
[развёртывание development](development-deployment.md), и использует тот же
`Jenkinsfile`. Где выполняются сборки, описано в
[jenkins-agent.md](jenkins-agent.md).

## Автоматический запуск CI/CD

| Параметр        | Значение                                                                               |
| --------------- | -------------------------------------------------------------------------------------- |
| Задание Jenkins | `inctagram-production`                                                                 |
| Исходная ветка  | `main`                                                                                 |
| Production URL  | <https://blackdragonmedia.info>                                                        |
| Реестр образов  | `ghcr.io/alextsapin/inctagram-frontend`                                                |
| Тег образа      | `prod-<build-number>-<commit-sha>`, где SHA берётся из `git rev-parse --short=12 HEAD` |
| Агент           | `frontend-builder`, 1 executor                                                         |
| Poll SCM        | `H/5 * * * *`                                                                          |

Изменения попадают в `main` релизным PR `develop` → `main`. Jenkins раз в пять
минут проверяет `main` и после мержа сам ставит сборку в очередь.

GitHub hook для запуска не подходит: Jenkins слушает только `127.0.0.1:8080`, и
сигнал от GitHub до него не доходит. Открывать Jenkins наружу не нужно.

Сборки `develop` и `main` идут на одном агенте с одним executor, поэтому никогда
не выполняются одновременно: вторая ждёт в очереди.

На 2 декабря 2026 production-сборка на агенте ещё не запускалась: `Jenkinsfile`
со стадией `Deploy Production` попадёт в `main` с ближайшим релизом. Первая такая
сборка заменит тестовый образ `bootstrap-test` на основном домене.

## Этапы pipeline

1. **Checkout**: получение кода и выбор канала. `develop` даёт `dev`, `main` даёт
   `prod`, остальные ветки дают `ci`.
2. **Prepare Node.js**: установка Node.js `22.23.4` с проверкой SHA-256.
3. **Check toolchain**: проверка Node.js, corepack и pnpm.
4. **Install dependencies**: `pnpm install --frozen-lockfile`.
5. **TypeScript**: генерация типов Next.js и `tsc --noEmit`.
6. **ESLint and Stylelint**: `pnpm lint`.
7. **Next.js build**: `pnpm build`.
8. **Build Docker image**: multi-stage сборка образа для `linux/amd64`.
9. **Push Docker image**: публикация в GHCR, только для `dev` и `prod`.
10. **Deploy Development**: только задание `inctagram-development`, ветка `develop`.
11. **Deploy Production**: только задание `inctagram-production`, ветка `main`,
    скрипт `scripts/deploy-production.sh`.

## Настройки Billing

В `Jenkinsfile` (блок `environment`) для заданий `inctagram-development` и `inctagram-production` заданы публичные origins страниц оплаты. Это не секреты; значения совпадают с `.env.example`. Подробности и таблица значений — в [развёртывании development](development-deployment.md#настройки-billing).

| Переменная | Значение в Jenkins | Назначение |
| --- | --- | --- |
| `NEXT_PUBLIC_STRIPE_CHECKOUT_ORIGIN` | `https://checkout.stripe.com` | Создание заказа Stripe и переход на платёжную страницу |
| `NEXT_PUBLIC_YOOKASSA_CHECKOUT_ORIGIN` | `https://yoomoney.ru` | То же для ЮКассы / YooMoney |

Для каждой переменной нужен один подтверждённый backend-командой HTTPS origin в каноническом виде, включая нестандартный порт, если он необходим. Не указывайте путь, завершающий слеш, логин, пароль, query, hash или маски доменов. Jenkins передаёт значения в Docker Buildx через `--build-arg`. Next.js встраивает их в клиентский код при сборке. Чтобы сменить origin, измените `Jenkinsfile` (или переопределите переменную в окружении задания) и пересоберите образ. Пустое или некорректное значение отключает создание и повтор POST у этого провайдера. Проверка существующего заказа, история, подписка и отключение автопродления остаются доступны.

На VPS в `/opt/inctagram-deploy/.env` укажите `BILLING_RECEIPT_ORIGINS` со списком подтверждённых HTTPS origins квитанций в том же формате через запятую. В `compose.yaml` передайте значение в `services.frontend.environment`, как в примере ниже. Сохраните остальные настройки. Для применения изменений пересоздайте контейнер frontend. Пересборка образа для этой серверной переменной не требуется. Пустой список блокирует открытие квитанций, история остаётся доступной.

## Однократная подготовка на VPS

Выполнено 2 декабря 2026. Повторять нужно, только если production-окружение
создаётся заново.

1.  В `/opt/inctagram-deploy/compose.yaml` образ берётся из переменной:

    ```yaml
    services:
        frontend:
            image: '${FRONTEND_IMAGE:?Set FRONTEND_IMAGE in .env}'
            container_name: inctagram
            environment:
                BILLING_RECEIPT_ORIGINS: "${BILLING_RECEIPT_ORIGINS:-}"
            restart: unless-stopped
            ports:
                - '127.0.0.1:3000:3000'
    ```

    Копия файла до изменения: `compose.yaml.before-agent`.

2.  В `/opt/inctagram-deploy/.env` ровно одна строка `FRONTEND_IMAGE=...` с
    образом, который сейчас работает. До первой production-сборки это
    `ghcr.io/alextsapin/inctagram-frontend:bootstrap-test`. Перед деплоем скрипт
    проверяет, что Compose видит тот же образ и тот же контейнер, что работают:

    ```sh
    cd /opt/inctagram-deploy
    docker compose -p inctagram-deploy --env-file .env -f compose.yaml config --images frontend
    docker compose -p inctagram-deploy --env-file .env -f compose.yaml ps -q frontend
    docker inspect -f '{{.Id}}' inctagram
    ```

    Первая команда выводит образ из `.env`, две последние одинаковый ID контейнера.

3.  Права для агента (UID `1000`), как в каталоге development:

    ```sh
    chown 1000:1000 /opt/inctagram-deploy /opt/inctagram-deploy/.env
    chmod 600 /opt/inctagram-deploy/.env
    ```

    `compose.yaml` остаётся за `root`: агент его только читает. В каталоге агент
    создаёт `.deploy.lock`, `backups/` и заменяет `.env`.

4.  Каталог подключён к агенту по тому же пути, в `/opt/jenkins-agent/compose.yaml`:

    ```yaml
    - /opt/inctagram-deploy:/opt/inctagram-deploy:rw
    ```

    Проверка изнутри агента описана в [jenkins-agent.md](jenkins-agent.md#проверка-агента).

## Обновление и откат

Скрипт `scripts/deploy-production.sh` устроен так же, как скрипт development:

-   сверяет работающий контейнер `inctagram` с сервисом `frontend` проекта
    `inctagram-deploy` и ID его образа с конфигурацией на диске;
-   до обновления сохраняет `compose.yaml`, `.env` и сведения об образе в
    `backups/<тег-сборки>.<суффикс>/`, а предыдущий образ удерживает локальным
    тегом `inctagram-rollback:<ID>`;
-   обновляет только сервис `frontend` из локального образа и до шести раз
    проверяет, что контейнер запущен с новым образом, а `http://127.0.0.1:3000/`
    изнутри контейнера отвечает HTTP 200;
-   при ошибке восстанавливает сохранённый `.env`, запускает предыдущий образ,
    повторяет проверку и завершает задание с ошибкой.

После успешной проверки скрипт один раз запрашивает
`https://blackdragonmedia.info/`. Ошибка этого запроса даёт только `WARNING` без
отката. Сейчас он всегда заканчивается таймаутом: сервер не открывает свой же
публичный адрес, так же и для development. Сайт снаружи при этом доступен.

## Если что-то пошло не так

-   **Сборка висит в очереди.** Агент занят другой сборкой (1 executor) или
    `frontend-builder` в состоянии `offline`, см. [jenkins-agent.md](jenkins-agent.md).
    Ещё одна причина: в `main` `Jenkinsfile` без `agent { label 'frontend-builder' }`.
-   **`Unexpected Compose service/container`.** Контейнер `inctagram` запущен не из
    проекта `inctagram-deploy` или не как сервис `frontend`. Проверить командами из
    шага 2 подготовки.
-   **`Permission denied`.** Проверить владельца `/opt/inctagram-deploy` и `.env`:
    должен быть UID `1000`.
-   **Логи деплоя:** Console Output сборки, стадия `Deploy Production`.
