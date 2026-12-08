/* eslint-disable no-magic-numbers */

import {
    getSubscriptionPlan,
    type PaymentType,
    type SubscriptionType,
} from '@/entities/subscription';

import type { GetMyPaymentsParams, MyPaymentsResponse, Payment } from '../model/types';

// Имитация сети: без задержки таблица не успевает показать loading-состояние
const MOCK_DELAY_MS = 400;

// Сколько платежей отдаёт мок: 55 записей — это 6 страниц по 10
const MOCK_PAYMENTS_COUNT = 55;

const DAY_MS = 24 * 60 * 60 * 1000;

// Длительность оплаченной подписки в днях — по тарифу
const SUBSCRIPTION_DURATION_DAYS = {
    DAILY: 1,
    WEEKLY: 7,
    MONTHLY: 30,
} as const;

const SUBSCRIPTION_TYPES: readonly SubscriptionType[] = ['DAILY', 'WEEKLY', 'MONTHLY'];
const PAYMENT_TYPES: readonly PaymentType[] = ['STRIPE', 'PAYPAL'];

const delay = (ms: number): Promise<void> =>
    new Promise(resolve => {
        setTimeout(resolve, ms);
    });

// Платежи генерируются один раз на модуль: при смене страницы данные должны
// быть теми же, иначе таблица будет «прыгать» между запросами
const MOCK_PAYMENTS: Payment[] = Array.from(
    { length: MOCK_PAYMENTS_COUNT },
    (_, index) => {
        const subscriptionType = SUBSCRIPTION_TYPES[index % SUBSCRIPTION_TYPES.length];
        const paymentType = PAYMENT_TYPES[index % PAYMENT_TYPES.length];
        // Свежие платежи сверху: каждый следующий на день старше
        const paidAt = new Date(Date.now() - index * DAY_MS);

        return {
            id: `mock-payment-${index + 1}`,
            paidAt: paidAt.toISOString(),
            subscriptionEndsAt: new Date(
                paidAt.getTime() + SUBSCRIPTION_DURATION_DAYS[subscriptionType] * DAY_MS,
            ).toISOString(),
            price: getSubscriptionPlan(subscriptionType).price,
            subscriptionType,
            paymentType,
        };
    },
);

// GET /api/v1/billing/payments?page=&pageSize=
export const getMockMyPayments = async ({
    page,
    pageSize,
}: GetMyPaymentsParams): Promise<MyPaymentsResponse> => {
    await delay(MOCK_DELAY_MS);

    const start = (page - 1) * pageSize;
    const totalCount = MOCK_PAYMENTS.length;

    return {
        items: MOCK_PAYMENTS.slice(start, start + pageSize),
        page,
        pageSize,
        pagesCount: Math.ceil(totalCount / pageSize),
        totalCount,
    };
};
