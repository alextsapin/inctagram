import { instance } from '@/shared/api';
import {
    enterBillingMockSession,
    subscribeToBillingMock,
} from '@/shared/api/mocks/billing';

import type { BillingEvent } from '../model/events';
import type {
    CheckoutResponse,
    CheckoutStatusResponse,
    CreateCheckoutDto,
    CurrentSubscriptionResponse,
} from '../model/types';

import {
    cancelMockSubscription,
    createMockCheckout,
    getMockCheckoutStatus,
    getMockCurrentSubscription,
} from './mocks';

// TODO: поставить false и удалить mocks.ts, когда бэкенд добавит
// /api/v1/billing
const USE_MOCKS = true;

// Адрес моковой страницы оплаты. Реального редиректа нет: экран оплаты
// (задача 6) должен проверить адрес этой функцией и, если true, сразу
// перейти к сверке статуса checkout, как будто возврат со Stripe уже был.
const MOCK_CHECKOUT_URL_PREFIX = '/mock-checkout/';

export const enterBillingSession = (userId: string): boolean =>
    USE_MOCKS && enterBillingMockSession(userId);

export const isMockCheckoutUrl = (checkoutUrl: string): boolean =>
    USE_MOCKS && checkoutUrl.startsWith(MOCK_CHECKOUT_URL_PREFIX);

export const subscribeToMockBillingEvents = (
    listener: (event: BillingEvent) => void,
): (() => void) => (USE_MOCKS ? subscribeToBillingMock(listener) : () => {});

export const subscriptionApi = {
    // GET /api/v1/billing/subscription — одна подписка и флаг canPurchase.
    // Access token добавляет interceptor instance.
    async getCurrentSubscription(): Promise<CurrentSubscriptionResponse> {
        if (USE_MOCKS) {
            return getMockCurrentSubscription();
        }

        const { data } = await instance.get<CurrentSubscriptionResponse>(
            '/api/v1/billing/subscription',
        );

        return data;
    },

    // POST /api/v1/billing/subscription/cancel — отмена подписки.
    // ПОДТВЕРЖДЕНО: путь без id в URL, тело не передаётся.
    async cancelSubscription(): Promise<void> {
        if (USE_MOCKS) {
            return cancelMockSubscription();
        }

        await instance.post('/api/v1/billing/subscription/cancel');
    },

    // POST /api/v1/billing/checkout — создаёт платёжную сессию и возвращает
    // checkoutId и ссылку на страницу оплаты.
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
    // signal отменяет уже выполняющийся запрос: поздний ответ не попадёт в кэш.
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
