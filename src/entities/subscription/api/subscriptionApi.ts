import { instance } from '@/shared/api';

import type {
    CheckoutResponse,
    CheckoutStatusResponse,
    CreateCheckoutDto,
    CurrentSubscriptionsResponse,
} from '../model/types';

import {
    createMockCheckout,
    getMockCheckoutStatus,
    getMockCurrentSubscriptions,
    updateMockAutoRenewal,
} from './mocks';

// TODO: поставить false и удалить mocks.ts, когда бэкенд добавит
// /api/v1/billing
const USE_MOCKS = true;

// Адрес моковой страницы оплаты. Реального редиректа нет: экран оплаты
// (задача 6) должен проверить адрес этой функцией и, если true, сразу
// перейти к опросу статуса checkout, как будто возврат со Stripe уже был.
const MOCK_CHECKOUT_URL_PREFIX = '/mock-checkout/';

export const isMockCheckoutUrl = (url: string): boolean =>
    USE_MOCKS && url.startsWith(MOCK_CHECKOUT_URL_PREFIX);

export const subscriptionApi = {
    // GET /api/v1/billing/subscription — подписки пользователя и общий флаг
    // автопродления. Access token добавляет interceptor instance.
    async getCurrentSubscriptions(): Promise<CurrentSubscriptionsResponse> {
        if (USE_MOCKS) {
            return getMockCurrentSubscriptions();
        }

        const { data } = await instance.get<CurrentSubscriptionsResponse>(
            '/api/v1/billing/subscription',
        );

        return data;
    },

    // PUT /api/v1/billing/subscription (AutoRenewalDto).
    // 204 No Content — тело ответа не читаем.
    async updateAutoRenewal(autoRenewal: boolean): Promise<void> {
        if (USE_MOCKS) {
            return updateMockAutoRenewal(autoRenewal);
        }

        await instance.put('/api/v1/billing/subscription', { autoRenewal });
    },

    // POST /api/v1/billing/checkout — создаёт платёжную сессию Stripe/PayPal
    // и возвращает ссылку на страницу оплаты.
    async createCheckout(dto: CreateCheckoutDto): Promise<CheckoutResponse> {
        if (USE_MOCKS) {
            return createMockCheckout(dto);
        }

        const { data } = await instance.post<CheckoutResponse>(
            '/api/v1/billing/checkout',
            dto,
        );

        return data;
    },

    // GET /api/v1/billing/checkout/{checkoutId} — статус оплаты.
    // Опрашивается хуком useCheckoutStatus, пока статус PENDING.
    // signal отменяет уже выполняющийся запрос, когда опрос прекращается
    // (тайм-аут или размонтирование): поздний ответ не попадёт в кэш.
    async getCheckoutStatus(
        checkoutId: string,
        signal?: AbortSignal,
    ): Promise<CheckoutStatusResponse> {
        if (USE_MOCKS) {
            return getMockCheckoutStatus(checkoutId, signal);
        }

        const { data } = await instance.get<CheckoutStatusResponse>(
            `/api/v1/billing/checkout/${encodeURIComponent(checkoutId)}`,
            { signal },
        );

        return data;
    },
};
