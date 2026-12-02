# Jenkins Build Agent

Документ описывает, как устроены сборки фронтенда на Frontend VPS: Jenkins
раздаёт задания, а собирает и выкладывает сайт отдельный контейнер-агент
`frontend-builder`. Здесь есть всё, чтобы проверить агент, перезапустить его,
поменять настройки и откатить изменения.

Как устроен сам деплой dev и production, описано в
[development-deployment.md](development-deployment.md) и
[production-deployment.md](production-deployment.md).

## Зачем агент

Раньше Jenkins (Controller) сам и раздавал задания, и собирал сайт. Тяжёлая
сборка (`next build`, Docker-образ) могла занять всю память контейнера Jenkins и
уронить его вместе с интерфейсом и историей сборок. Кроме того, у Jenkins был
доступ к `docker.sock`, то есть фактически ко всему серверу.

Теперь:

-   **Jenkins только раздаёт задания.** У встроенного узла `Built-In Node`
    0 executors, доступа к Docker и каталогам деплоя у Jenkins нет.
-   **Собирает и выкладывает агент `frontend-builder`.** У него свой лимит памяти,
    и сборка не может уронить Jenkins.
-   **У агента 1 executor.** Сборки dev и production не идут одновременно: вторая
    ждёт в очереди.
-   **Новых публичных портов нет.** Агент подключается к Jenkins по внутренней
    сети Docker через WebSocket.

## Схема

```text
Frontend VPS
├── jenkins          Jenkins Controller, 127.0.0.1:8080, 0 executors
│                    тома: только jenkins_home
├── jenkins-agent    агент frontend-builder, 1 executor
│                    сеть jenkins_default → http://jenkins:8080/ (WebSocket)
│                    тома: agent_workdir, /var/run/docker.sock,
│                          /opt/inctagram-dev-deploy, /opt/inctagram-deploy
├── inctagram-dev    dev-сайт, 127.0.0.1:3001
└── inctagram        production-сайт, 127.0.0.1:3000
```

Образ сайта собирает Docker сервера: агент отдаёт ему команду через
`/var/run/docker.sock`. Поэтому собранный образ сразу доступен для деплоя, а кэш
слоёв Docker общий для всех сборок.

## Файлы на сервере

| Файл                              | Что в нём                                                     |
| --------------------------------- | ------------------------------------------------------------- |
| `/opt/jenkins-agent/Dockerfile`   | образ агента `inctagram-jenkins-agent:1.0`                    |
| `/opt/jenkins-agent/compose.yaml` | контейнер `jenkins-agent`                                     |
| `/opt/jenkins-agent/.env`         | секрет агента `JENKINS_AGENT_SECRET`, владелец `root`, `600`  |
| `/opt/jenkins/compose.yaml`       | контейнер `jenkins` (Controller)                              |
| `/opt/inctagram-dev-deploy/`      | Compose-проект dev-сайта, см. development-deployment.md       |
| `/opt/inctagram-deploy/`          | Compose-проект production-сайта, см. production-deployment.md |
| `*.before-agent`, `*.before-prod` | копии файлов до подключения агента, для отката                |

Секрет агента хранится только в `.env` на сервере и в Jenkins. В репозиторий и в
чаты его не копируем.

## Образ агента

Основа: официальный `jenkins/inbound-agent:latest-jdk21`, он сам подключается к
Jenkins. Добавлены только клиентские программы Docker и то, что нужно скриптам
деплоя.

```dockerfile
FROM jenkins/inbound-agent:latest-jdk21

USER root

# curl и сертификаты: ключ репозитория Docker и Node.js в pipeline.
# util-linux даёт flock: им скрипт деплоя ставит блокировку.
# Из Docker ставим только клиент: сам Docker Engine работает на сервере.
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates curl util-linux \
    && install -m 0755 -d /etc/apt/keyrings \
    && curl -fsSL --retry 3 https://download.docker.com/linux/debian/gpg \
       -o /etc/apt/keyrings/docker.asc \
    && chmod a+r /etc/apt/keyrings/docker.asc \
    && echo "deb [arch=amd64 signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/debian $(. /etc/os-release && echo "$VERSION_CODENAME") stable" \
       > /etc/apt/sources.list.d/docker.list \
    && apt-get update \
    && apt-get install -y --no-install-recommends \
       docker-ce-cli \
       docker-buildx-plugin \
       docker-compose-plugin \
    && rm -rf /var/lib/apt/lists/*

# Сборки идут от обычного пользователя jenkins (UID 1000), не от root
USER jenkins
```

Тег `latest-jdk21` плавающий: при пересборке образа приедет новая версия агента.
Поэтому новый образ собираем с новым тегом (`1.1`, `1.2`) и меняем его в
`compose.yaml` только после проверки.

## Контейнер агента

`/opt/jenkins-agent/compose.yaml`:

```yaml
services:
    jenkins-agent:
        image: inctagram-jenkins-agent:1.0
        container_name: jenkins-agent
        restart: unless-stopped
        environment:
            JENKINS_URL: http://jenkins:8080/
            JENKINS_AGENT_NAME: frontend-builder
            JENKINS_SECRET: ${JENKINS_AGENT_SECRET:?Set JENKINS_AGENT_SECRET in .env}
            JENKINS_WEB_SOCKET: 'true'
            JENKINS_AGENT_WORKDIR: /home/jenkins/agent
        mem_limit: 2560m
        group_add:
            - '988'
        volumes:
            - agent_workdir:/home/jenkins/agent
            - /var/run/docker.sock:/var/run/docker.sock
            - /opt/inctagram-dev-deploy:/opt/inctagram-dev-deploy:rw
            - /opt/inctagram-deploy:/opt/inctagram-deploy:rw
        networks:
            - jenkins_default

volumes:
    agent_workdir:

networks:
    jenkins_default:
        external: true
```

-   **`JENKINS_URL: http://jenkins:8080/`.** Адрес Jenkins внутри сети
    `jenkins_default`: эту сеть создаёт Compose-проект Jenkins, агент подключается
    к ней как к внешней (`external: true`).
-   **`group_add: "988"`.** Номер группы `docker` на сервере
    (`getent group docker`). Без неё пользователь `jenkins` в агенте не сможет
    пользоваться `docker.sock`. Если группу на сервере пересоздадут, номер нужно
    поменять.
-   **`mem_limit: 2560m`.** Первая сборка с лимитом 2 ГБ упиралась в него сотни раз,
    поэтому лимит поднят до 2,5 ГБ (замеры ниже).
-   **Каталоги деплоя подключены по тому же пути, что на сервере.** Скрипты
    деплоя вызывают `docker compose` внутри агента, а Docker на сервере ищет файлы
    по тем же путям у себя.
-   **`agent_workdir`.** Рабочие каталоги сборок и кэш pnpm. Том сохраняется при
    пересоздании агента.

## Узел в Jenkins

**Manage Jenkins → Nodes → frontend-builder → Configure:**

| Поле                  | Значение                                                   |
| --------------------- | ---------------------------------------------------------- |
| Number of executors   | `1`                                                        |
| Remote root directory | `/home/jenkins/agent`                                      |
| Labels                | `frontend-builder`                                         |
| Usage                 | Only build jobs with label expressions matching this node  |
| Launch method         | Launch agent by connecting it to the controller, WebSocket |

**Built-In Node:** Number of executors `0`.

В `Jenkinsfile` все сборки привязаны к агенту:

```groovy
pipeline {
    agent { label 'frontend-builder' }
    // ...
}
```

Задание с `agent any` не запустится: у Jenkins нет своих executors, а агент берёт
только задания с меткой `frontend-builder`. Такая сборка будет висеть в очереди.

| Задание                 | Ветка     | Запуск                   |
| ----------------------- | --------- | ------------------------ |
| `inctagram-development` | `develop` | Poll SCM `H/5 * * * *`   |
| `inctagram-production`  | `main`    | Poll SCM `H/5 * * * *`   |
| `agent-check`           | —         | вручную, проверка агента |

GitHub hook для запуска не подходит: Jenkins слушает только `127.0.0.1:8080`, и
сигнал от GitHub до него не доходит. Открывать Jenkins наружу не нужно: Poll SCM
сам раз в 5 минут проверяет ветку и запускает сборку, если в ней появились коммиты.

## Права

| Кто                               | UID / группа           | Доступ                                                  |
| --------------------------------- | ---------------------- | ------------------------------------------------------- |
| пользователь `jenkins` в агенте   | `1000`, группа `988`   | `docker.sock`, запись в каталоги деплоя                 |
| каталоги деплоя                   | владелец `1000`        | агент создаёт `.deploy.lock`, `backups/`, меняет `.env` |
| `.env` в каталогах деплоя         | владелец `1000`, `600` | читает и перезаписывает только агент (и `root`)         |
| `compose.yaml` в каталогах деплоя | владелец `root`, `644` | агент только читает                                     |

## Замеры

Сервер: 4 vCPU, 3,8 ГБ RAM, 50 ГБ диска.

| Что                                   | Значение                                                              |
| ------------------------------------- | --------------------------------------------------------------------- |
| Сборка dev на агенте (#12, новый код) | 5 мин 34 с                                                            |
| Сборка dev на самом Jenkins (#11)     | 3 мин 29 с                                                            |
| Повтор #12 через Replay (#13)         | 1 мин 58 с: тот же коммит, Docker-образ целиком из кэша               |
| Пик памяти агента за сборку           | 1,83 ГиБ из 2,5 ГиБ, упирания в лимит 0, OOM 0                        |
| Первая сборка с лимитом 2 ГБ          | пик 2 ГиБ, упирался в лимит 719 раз, OOM 0                            |
| Процессор сервера во время #13        | пик 53 % от 4 vCPU, steal 0 %                                         |
| Процессор агента во время #13         | пик 210 % (около 2 ядер), память 1,04 ГиБ                             |
| Swap во время #13                     | 0: подкачка не использовалась                                         |
| Память в простое                      | агент ~90 МБ, Jenkins ~470–600 МБ, сайты 50–130 МБ                    |
| Диск                                  | занято 21 ГБ из 50, свободно 26 ГБ                                    |
| Docker на диске                       | образы 2,8 ГБ, тома 2,6 ГБ, кэш сборок 8 ГБ (5,3 ГБ можно освободить) |

Процессор замерен на #13, где Docker-образ взялся из кэша. В сборке с новым кодом
после проверок ещё выполняется `next build` внутри Docker (около 1–2 минут), он
нагружает сервер примерно так же. Замерить его можно теми же командами при
следующем мерже (см. «Как замерить нагрузку» ниже).

Разница во времени между #11 и #12 почти вся в одном шаге: `next build` внутри
`docker buildx build` (54,7 с против 110,7 с). Этот шаг выполняет Docker сервера,
а не агент, одним и тем же builder'ом `default`. Стадии, которые выполняет сам
агент (TypeScript, ESLint, `next build`), шли одинаково. Скорее всего, во время
#12 серверу досталось меньше процессора. Сравнить по следующим сборкам.

Пик памяти агента смотрим так (значения с момента последнего запуска контейнера):

```bash
docker exec jenkins-agent cat /sys/fs/cgroup/memory.peak
docker exec jenkins-agent cat /sys/fs/cgroup/memory.events
```

В `memory.events` строка `max` показывает, сколько раз агент упирался в лимит, а
`oom_kill`, сколько процессов было убито из-за нехватки памяти.

### Как замерить нагрузку

Перед сборкой запускаем запись в фоне (по 7 минут), потом запускаем сборку:

```bash
nohup vmstat -t 5 84 > /tmp/build-vmstat.txt 2>&1 &
nohup sh -c 'for i in $(seq 1 70); do date +%T; docker stats --no-stream --format "{{.Name}} {{.CPUPerc}} {{.MemUsage}}" jenkins-agent jenkins inctagram-dev inctagram; sleep 4; done' > /tmp/build-stats.txt 2>&1 &
```

После сборки:

```bash
# Процессор всего сервера, steal (процессор, который забрали соседи по хостингу), swap
awk 'NR>2 && $15!="" {u=$13+$14; n++; t+=u; if(u>m)m=u; if($17>s)s=$17; if($3>w)w=$3} END{printf "CPU max %d%%, CPU avg %d%%, steal max %d%%, swap max %d MB\n", m, t/n, s, w/1024}' /tmp/build-vmstat.txt

# Самые нагруженные моменты агента (100 % = одно ядро)
grep '^jenkins-agent' /tmp/build-stats.txt | sort -k2 -rn | head -3

# Диск
df -h /
docker system df
```

`docker stats` агента не включает сборку образа: её выполняет Docker сервера.
Поэтому общую загрузку смотрим через `vmstat`.

**Кэш сборок Docker растёт** с каждой сборкой (на 2 декабря 8 ГБ). Когда на диске
останется меньше 10 ГБ, старый кэш можно удалить, следующая сборка образа будет
дольше:

```bash
docker builder prune --filter until=168h
```

## Проверка агента

**В Jenkins.** На главной в **Build Executor Status** у `frontend-builder` `0/1`
без `(offline)`. Задание `agent-check` за несколько секунд проверяет агент:
имя узла, пользователя, доступ к Docker, Compose и buildx, запись в каталог dev и
наличие `flock`, `timeout`, `curl`, `git`, `sha256sum`.

**На сервере:**

```bash
# Контейнер работает
docker ps --filter name=jenkins --format '{{.Names}}: {{.Status}}'

# Пользователь агента: должно быть 1000
docker exec jenkins-agent id -u

# Каталог production виден и доступен для записи
docker exec jenkins-agent sh -c 'touch /opt/inctagram-deploy/.write-test && rm /opt/inctagram-deploy/.write-test && echo WRITE OK'

# Агент видит production-контейнер так же, как скрипт деплоя
docker exec -w /opt/inctagram-deploy jenkins-agent docker compose -p inctagram-deploy --env-file .env -f compose.yaml ps -q frontend
```

## Частые задачи

Перед изменением файла делаем копию, после изменения проверяем
`docker compose config --quiet && echo OK`. Агент перезапускаем, только когда у
`frontend-builder` нет запущенной сборки: идущая сборка упадёт.

**Применить изменения `compose.yaml` агента:**

```bash
cd /opt/jenkins-agent
docker compose config --quiet && echo OK
docker compose up -d
```

Через полминуты агент сам подключится к Jenkins.

**Агент `offline`.** Смотрим последние строки лога:

```bash
docker logs jenkins-agent --tail 50
```

Частые причины: Jenkins ещё запускается (агент подключится сам), сменился секрет
узла, контейнер Jenkins пересоздан без сети `jenkins_default`.

**Сменить секрет агента.** Секрет показан на странице узла
**Manage Jenkins → Nodes → frontend-builder**. Вводим его так, чтобы он не попал
на экран и в историю команд:

```bash
cd /opt/jenkins-agent
read -rsp 'Secret: ' secret && printf 'JENKINS_AGENT_SECRET=%s\n' "$secret" > .env && unset secret
chmod 600 .env
docker compose up -d
```

**Обновить образ агента:**

```bash
cd /opt/jenkins-agent
docker build -t inctagram-jenkins-agent:1.1 .
```

Затем в `compose.yaml` поменять `image` на `1.1`, `docker compose up -d` и
запустить `agent-check`. Старый образ `1.0` остаётся на сервере для отката.

**Откат.** Вернуть файл из копии и пересоздать контейнер:

| Что откатить                        | Копия                                             |
| ----------------------------------- | ------------------------------------------------- |
| подключение production к агенту     | `/opt/jenkins-agent/compose.yaml.before-prod`     |
| настройки Jenkins до агента         | `/opt/jenkins/compose.yaml.before-agent`          |
| `compose.yaml` production до агента | `/opt/inctagram-deploy/compose.yaml.before-agent` |

Если вернуть Jenkins старый `compose.yaml`, ему снова нужны executors у
`Built-In Node` и `agent any` в `Jenkinsfile`, иначе сборкам негде выполняться.

## Известные особенности

-   **`WARNING: Public HTTPS check failed`** в конце деплоя. Сервер не открывает свой
    же публичный адрес: `curl` с самого сервера на `https://dev.blackdragonmedia.info/`
    тоже ждёт до таймаута. Так было и до агента. Сайт снаружи доступен, а деплой
    проверяется изнутри контейнера сайта, поэтому сборка не падает.
-   **Production-сборки идут по `Jenkinsfile` из `main`.** Пока в `main` нет метки
    `frontend-builder`, задание `inctagram-production` будет ждать в очереди.
-   **Лимит памяти агента не действует на `docker buildx build`.** Образ собирает
    Docker сервера, его память в `memory.peak` агента не входит.
