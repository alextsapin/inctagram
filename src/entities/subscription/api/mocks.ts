import {
    createInitialPayments,
    createSubscription,
    delay,
    MOCK_DELAY_MS,
    MOCK_PAYMENT_PROCESSING_MS,
    readCheckouts,
    readPayments,
    readSubscriptions,
    withNextPaymentAt,
    writeCheckouts,
    writePayments,
    writeSubscriptions,
    type BillingPayment,
} from '@/shared/api/mocks/billing';

import { getSubscriptionPlan } from '../model/plans';
import type {
    CheckoutResponse,
    CheckoutStatusResponse,
    CreateCheckoutDto,
    CurrentSubscriptionsResponse,
} from '../model/types';

// Переключатели для ручной проверки экранов, пока бэкенда нет.
// MOCK_HAS_ACTIVE_SUBSCRIPTION — есть ли активная подписка у пользователя.
// MOCK_PAYMENT_SUCCEEDS — пройдёт ли оплата успешно (иначе статус FAILED).
// MOCK_AUTO_RENEWAL_UPDATE_FAILS — падает ли переключение автопродления
// (для проверки отката чекбокса).
export const MOCK_HAS_ACTIVE_SUBSCRIPTION = true;
export const MOCK_PAYMENT_SUCCEEDS = true;
export const MOCK_AUTO_RENEWAL_UPDATE_FAILS = false;

// GET /api/v1/billing/subscription
export const getMockCurrentSubscriptions =
    async (): Promise<CurrentSubscriptionsResponse> => {
        await delay(MOCK_DELAY_MS);

        const stored = readSubscriptions();

        if (stored !== null) {
            return stored;
        }

        // Переключатель задаёт только начальное состояние: после оплаты
        // подписка появляется в sessionStorage и возвращается независимо от него
        if (!MOCK_HAS_ACTIVE_SUBSCRIPTION) {
            return { items: [], autoRenewal: false };
        }

        // Подписки ещё нет: показываем демо-подписку, чтобы экран текущей
        // подписки было на чём проверять
        const response: CurrentSubscriptionsResponse = {
            items: withNextPaymentAt([createSubscription('MONTHLY', new Date())], true),
            autoRenewal: true,
        };

        writeSubscriptions(response);

        return response;
    };

// PUT /api/v1/billing/subscription
export const updateMockAutoRenewal = async (autoRenewal: boolean): Promise<void> => {
    await delay(MOCK_DELAY_MS);

    if (MOCK_AUTO_RENEWAL_UPDATE_FAILS) {
        throw new Error('Auto renewal update failed');
    }

    const stored = readSubscriptions();

    if (stored === null) {
        return;
    }

    writeSubscriptions({
        autoRenewal,
        items: withNextPaymentAt(stored.items, autoRenewal),
    });
};

// POST /api/v1/billing/checkout
export const createMockCheckout = async (
    dto: CreateCheckoutDto,
): Promise<CheckoutResponse> => {
    await delay(MOCK_DELAY_MS);

    const checkoutId = `mock-checkout-${Date.now()}`;
    const checkouts = readCheckouts();

    checkouts[checkoutId] = {
        subscriptionType: dto.subscriptionType,
        paymentType: dto.paymentType,
        createdAt: Date.now(),
    };
    writeCheckouts(checkouts);

    // Реальной страницы оплаты нет: возвращаем адрес-заглушку, по которому
    // экран оплаты поймёт, что это мок, и не будет делать редирект наружу
    return { url: `/mock-checkout/${checkoutId}` };
};

// GET /api/v1/billing/checkout/{checkoutId}
export const getMockCheckoutStatus = async (
    checkoutId: string,
): Promise<CheckoutStatusResponse> => {
    await delay(MOCK_DELAY_MS);

    const checkout = readCheckouts()[checkoutId];

    // Неизвестный checkoutId — ошибка контракта, как 404 у реального бэкенда
    if (checkout === undefined) {
        throw new Error(`Checkout ${checkoutId} not found`);
    }

    if (!MOCK_PAYMENT_SUCCEEDS) {
        return { status: 'FAILED' };
    }

    if (Date.now() - checkout.createdAt < MOCK_PAYMENT_PROCESSING_MS) {
        return { status: 'PENDING' };
    }

    // Оплата прошла: подписка и платёж создаются вместе, один раз. Флаг paid
    // не даёт повторному опросу статуса продублировать их
    if (checkout.paid !== true) {
        const stored = readSubscriptions();
        const existingItems = stored?.items ?? [];
        const lastItem = existingItems[existingItems.length - 1];
        // UC-3: если подписка уже есть, новая начинается после текущей,
        // а не с текущего момента
        const startsAt = lastItem === undefined ? new Date() : new Date(lastItem.endsAt);
        // Успешная оплата всегда включает автопродление: в Create payment
        // обязательный чекбокс «I agree»
        const autoRenewal = true;
        const subscription = createSubscription(checkout.subscriptionType, startsAt);
        const paidAt = new Date();

        writeSubscriptions({
            autoRenewal,
            items: withNextPaymentAt([...existingItems, subscription], autoRenewal),
        });

        // subscriptionEndsAt берём у уже созданной подписки, чтобы даты
        // подписки и платежа не могли разойтись
        const payment: BillingPayment = {
            id: `mock-payment-${paidAt.getTime()}`,
            paidAt: paidAt.toISOString(),
            subscriptionEndsAt: subscription.endsAt,
            price: getSubscriptionPlan(checkout.subscriptionType).price,
            subscriptionType: checkout.subscriptionType,
            paymentType: checkout.paymentType,
        };

        // Новые платежи сверху. Если историю ещё ни разу не открывали, стартовые
        // платежи создаём здесь же: иначе в sessionStorage попадёт только новый
        // платёж, и ленивая инициализация в getMockMyPayments уже не сработает
        const existingPayments =
            readPayments() ??
            createInitialPayments(type => getSubscriptionPlan(type).price);

        writePayments([payment, ...existingPayments]);

        const checkouts = readCheckouts();

        checkouts[checkoutId] = { ...checkout, paid: true };
        writeCheckouts(checkouts);
    }

    return { status: 'PAID' };
};
