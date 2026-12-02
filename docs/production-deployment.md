# Production CI/CD Pipeline

## Overview
Автоматизированный процесс сборки и деплоя Inctagram на production-сервер (`blackdragonmedia.info`).

## Architecture
- **CI Server**: Jenkins 2.580.3
- **Build Agent**: `frontend-builder` (Docker container, 1 executor)
- **Registry**: GitHub Container Registry (`ghcr.io/alextsapin/inctagram-frontend`)
- **Deploy Target**: `/opt/inctagram-deploy` on VPS

## Pipeline Stages
1. **Checkout** — клонирование кода, определение канала (`dev`/`prod`/`ci`)
2. **Prepare Node.js** — установка Node.js v22.23.4 с проверкой SHA-256
3. **Check toolchain** — верификация pnpm и corepack
4. **Install dependencies** — `pnpm install --frozen-lockfile`
5. **TypeScript** — генерация типов Next.js + `tsc --noEmit`
6. **ESLint & Stylelint** — линтинг кода и стилей
7. **Next.js build** — оптимизированная сборка (Turbopack)
8. **Build Docker image** — multi-stage build для linux/amd64
9. **Push Docker image** — публикация в GHCR (только dev/prod)
10. **Deploy Development** — деплой на dev.blackdragonmedia.info (ветка develop)
11. **Deploy Production** — деплой на blackdragonmedia.info (ветка main)

## Key Constraints
- ⚠️ **No parallel builds**: агент имеет 1 executor → dev и prod сборки выполняются последовательно
- 🔄 **Auto-rollback**: скрипт деплоя автоматически откатывается при failed health check
- 🔒 **Atomic updates**: замена `.env` через `mv` для минимизации downtime
- 📋 **Backup**: предыдущая конфигурация сохраняется в `/opt/inctagram-deploy/backups/`

## Deploy Script Details
Файл: `scripts/deploy-production.sh`

Требования к окружению:
- Каталог `/opt/inctagram-deploy` с правами UID 1000
- Файлы: `compose.yaml`, `.env` (с переменной `FRONTEND_IMAGE=`)
- Контейнер: `inctagram` (сервис `frontend` в проекте `inctagram-deploy`)
- Health check: HTTP 200 на `http://127.0.0.1:3000/` + публичный HTTPS check

## Jenkins Jobs
| Job | Branch | Trigger | Agent |
|-----|--------|---------|-------|
| `inctagram-development` | `develop` | GitHub hook | `frontend-builder` |
| `inctagram-production` | `main` | GitHub hook | `frontend-builder` |

## Troubleshooting
- Если сборка висит — возможно, агент занят другой сборкой (1 executor)
- Если деплой падает с Permission denied — проверить права UID 1000 на `/opt/inctagram-deploy`
- Логи деплоя: Console Output в Jenkins → стадия Deploy Production