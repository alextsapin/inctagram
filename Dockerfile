
# Default backend origin for build-time rendering and the standalone server
ARG SERVER_API_URL="https://api.blackdragonmedia.info"

# Stage 1 — install dependencies
FROM node:22.23.4-bookworm-slim AS deps

WORKDIR /app

ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./

RUN corepack enable \
    && corepack pnpm install --frozen-lockfile


# Stage 2 — build Next.js
FROM node:22.23.4-bookworm-slim AS builder

WORKDIR /app

ENV NEXT_TELEMETRY_DISABLED=1
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0

COPY --from=deps /app/node_modules ./node_modules
COPY . .

# Public environment variables are set at build time
ARG NEXT_PUBLIC_STRIPE_CHECKOUT_ORIGIN=""
ARG NEXT_PUBLIC_YOOKASSA_CHECKOUT_ORIGIN=""
ARG NEXT_PUBLIC_API_URL="https://api.blackdragonmedia.info"
ARG NEXT_PUBLIC_CLIENT_IP_ENABLED="false"
ARG NEXT_PUBLIC_CLIENT_IP_HEADER="X-Client-IP"
ARG NEXT_PUBLIC_CLIENT_IP_SERVICE_URL="https://api.ipify.org?format=json"
ARG NEXT_PUBLIC_RECAPTCHA_SITE_KEY_CHECKBOX=""
ARG NEXT_PUBLIC_RECAPTCHA_SITE_KEY_INVISIBLE=""
ARG SERVER_API_URL
ARG SITE_URL

ENV NEXT_PUBLIC_STRIPE_CHECKOUT_ORIGIN=$NEXT_PUBLIC_STRIPE_CHECKOUT_ORIGIN
ENV NEXT_PUBLIC_YOOKASSA_CHECKOUT_ORIGIN=$NEXT_PUBLIC_YOOKASSA_CHECKOUT_ORIGIN
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
ENV NEXT_PUBLIC_CLIENT_IP_ENABLED=$NEXT_PUBLIC_CLIENT_IP_ENABLED
ENV NEXT_PUBLIC_CLIENT_IP_HEADER=$NEXT_PUBLIC_CLIENT_IP_HEADER
ENV NEXT_PUBLIC_CLIENT_IP_SERVICE_URL=$NEXT_PUBLIC_CLIENT_IP_SERVICE_URL
ENV NEXT_PUBLIC_RECAPTCHA_SITE_KEY_CHECKBOX=$NEXT_PUBLIC_RECAPTCHA_SITE_KEY_CHECKBOX
ENV NEXT_PUBLIC_RECAPTCHA_SITE_KEY_INVISIBLE=$NEXT_PUBLIC_RECAPTCHA_SITE_KEY_INVISIBLE
ENV SERVER_API_URL=$SERVER_API_URL
ENV SITE_URL=$SITE_URL

RUN corepack enable \
    && corepack pnpm build


# Stage 3 — production runtime
FROM node:22.23.4-bookworm-slim AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
ARG SERVER_API_URL
ARG SITE_URL
ENV SERVER_API_URL=$SERVER_API_URL
ENV SITE_URL=$SITE_URL

RUN mkdir -p .next && chown node:node .next

COPY --from=builder --chown=node:node /app/.next/standalone ./
COPY --from=builder --chown=node:node /app/.next/static ./.next/static
COPY --from=builder --chown=node:node /app/public ./public

USER node

EXPOSE 3000

CMD ["node", "server.js"]
