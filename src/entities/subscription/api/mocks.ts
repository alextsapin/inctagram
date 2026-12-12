import {
    DAY_MS,
    delay,
    MOCK_DELAY_MS,
    MOCK_PAYMENT_PROCESSING_MS,
    readCheckouts,
    readOrInitPaymentMethods,
    readOrInitPayments,
    readOrInitPlans,
    readOrInitSubscription,
    readSubscriptionState,
    writeCheckouts,
    writePayments,
    writeSubscriptionState,
    type BillingPayment,
    type BillingPlan,
    type BillingSubscription,
} from '@/shared/api/mocks/billing';

import type {
    CheckoutResponse,
    CheckoutStatusResponse,
    CreateCheckoutDto,
    CurrentSubscriptionResponse,
    PaymentMethod,
    Plan,
} from '../model/types';

// Переключатели для ручной проверки экранов, пока бэкенда нет.
// MOCK_PAYMENT_SUCCEEDS — пройдёт ли оплата успешно (иначе статус FAILED).
// MOCK_CANCEL_SUBSCRIPTION_FAILS — падает ли отмена подписки (для проверки
// отката UI на ошибку).
export const MOCK_PAYMENT_SUCCEEDS = true;
export const MOCK_CANCEL_SUBSCRIPTION_FAILS = false;

const toPlan = (plan: BillingPlan): Plan => ({
    id: plan.id,
    subscriptionType: plan.subscriptionType,
    durationDays: plan.durationDays,
    price: plan.price,
    currency: plan.currency,
});

const toPaymentMethod = (method: {
    id: string;
    provider: 'STRIPE' | 'YOOKASSA';
    name: string;
}): PaymentMethod => ({
    id: method.id,
    provider: method.provider,
    name: method.name,
});

// GET /api/v1/billing/plans
export const getMockPlans = async (): Promise<{ items: Plan[] }> => {
    await delay(MOCK_DELAY_MS);

    return { items: readOrInitPlans().map(toPlan) };
};

// GET /api/v1/billing/payment-methods
// ЧЕРНОВИК: документ допускает зависимость методов оплаты от тарифа, но
// в демо-каталоге все методы доступны для всех тарифов, поэтому planId
// пока ни на что не влияет — просто принимается и игнорируется. Когда
// появится реальная зависимость (или бэкенд подтвердит, что её нет),
// эту заглушку нужно будет заменить настоящей фильтрацией.
export const getMockPaymentMethods = async (
    planId?: string,
): Promise<{ items: PaymentMethod[] }> => {
    if (process.env.NODE_ENV !== 'production' && planId !== undefined) {
        // Осознанный dev-only лог, тот же паттерн, что в useUpdateProfile.ts
        // eslint-disable-next-line no-console
        console.warn(
            `getMockPaymentMethods: planId="${planId}" получен, но мок его ` +
                'не учитывает — в демо-каталоге все методы доступны для всех ' +
                'тарифов (см. ЧЕРНОВИК выше)',
        );
    }

    await delay(MOCK_DELAY_MS);

    return { items: readOrInitPaymentMethods().map(toPaymentMethod) };
};

// Подписка истекла по endsAt: доступ закончился, покупка снова доступна.
// Проверка выполняется при каждом чтении, поэтому истечение не требует
// отдельного таймера.
const readCurrentSubscriptionResponse = (): CurrentSubscriptionResponse => {
    const state = readOrInitSubscription();
    const { subscription } = state;

    if (subscription === null) {
        return { subscription: null, canPurchase: true };
    }

    if (Date.now() >= new Date(subscription.endsAt).getTime()) {
        writeSubscriptionState({ subscription: null });

        return { subscription: null, canPurchase: true };
    }

    // ЧЕРНОВИК: canPurchase становится true только когда подписки нет.
    // Отмена (status: CANCELLED, но endsAt ещё не наступил) покупку
    // немедленно не разблокирует.
    return { subscription, canPurchase: false };
};

// GET /api/v1/billing/subscription
export const getMockCurrentSubscription =
    async (): Promise<CurrentSubscriptionResponse> => {
        await delay(MOCK_DELAY_MS);

        return readCurrentSubscriptionResponse();
    };

// POST /api/v1/billing/subscription/cancel
// Мутация не создаёт подписку, которой не было: читаем состояние без
// инициализации, иначе отмена как первый вызов биллинга молча
// материализовала бы демо-подписку и тут же её отменила.
export const cancelMockSubscription = async (): Promise<void> => {
    await delay(MOCK_DELAY_MS);

    if (MOCK_CANCEL_SUBSCRIPTION_FAILS) {
        throw new Error('Subscription cannot be cancelled');
    }

    const state = readSubscriptionState();

    if (state === null || state.subscription === null) {
        throw new Error('Subscription cannot be cancelled');
    }

    const { subscription } = state;

    // Идемпотентно: повторная отмена безопасна, ничего не делаем
    if (subscription.status === 'CANCELLED') {
        return;
    }

    if (!subscription.canCancel) {
        throw new Error('Subscription cannot be cancelled');
    }

    // ЧЕРНОВИК: доступ сохраняется до конца оплаченного периода, поэтому
    // endsAt не меняется; nextPaymentAt обнуляется.
    writeSubscriptionState({
        subscription: {
            ...subscription,
            status: 'CANCELLED',
            nextPaymentAt: null,
            canCancel: false,
        },
    });
};

// POST /api/v1/billing/checkout
export const createMockCheckout = async (
    dto: CreateCheckoutDto,
): Promise<CheckoutResponse> => {
    await delay(MOCK_DELAY_MS);

    const plan = readOrInitPlans().find(item => item.id === dto.planId);

    if (plan === undefined) {
        throw new Error(`Unknown plan: ${dto.planId}`);
    }

    const paymentMethod = readOrInitPaymentMethods().find(
        item => item.id === dto.paymentMethodId,
    );

    if (paymentMethod === undefined) {
        throw new Error(`Unknown payment method: ${dto.paymentMethodId}`);
    }

    // Как 409 у бэкенда: купить можно только когда подписки нет
    if (!readCurrentSubscriptionResponse().canPurchase) {
        throw new Error('Subscription purchase is not available');
    }

    const checkoutId = `mock-checkout-${Date.now()}`;
    const checkouts = readCheckouts();

    checkouts[checkoutId] = {
        planId: dto.planId,
        paymentMethodId: dto.paymentMethodId,
        createdAt: Date.now(),
    };
    writeCheckouts(checkouts);

    // Реальной страницы оплаты нет: возвращаем адрес-заглушку, по которому
    // экран оплаты поймёт, что это мок, и не будет делать редирект наружу
    return { checkoutId, checkoutUrl: `/mock-checkout/${checkoutId}` };
};

const createPaidSubscription = (
    plan: BillingPlan,
    startsAt: Date,
): BillingSubscription => {
    const endsAt = new Date(startsAt.getTime() + plan.durationDays * DAY_MS);

    return {
        id: `mock-subscription-${startsAt.getTime()}`,
        planId: plan.id,
        status: 'ACTIVE',
        startsAt: startsAt.toISOString(),
        endsAt: endsAt.toISOString(),
        nextPaymentAt: endsAt.toISOString(),
        canCancel: true,
    };
};

// GET /api/v1/billing/checkout/{checkoutId}
export const getMockCheckoutStatus = async (
    checkoutId: string,
    signal?: AbortSignal,
): Promise<CheckoutStatusResponse> => {
    // Отменённый запрос не должен ни ждать задержку, ни менять состояние
    if (signal?.aborted) {
        throw new DOMException('Aborted', 'AbortError');
    }

    await delay(MOCK_DELAY_MS);

    if (signal?.aborted) {
        throw new DOMException('Aborted', 'AbortError');
    }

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
    // не даёт повторной сверке статуса продублировать их
    if (checkout.paid !== true) {
        const plan = readOrInitPlans().find(item => item.id === checkout.planId);
        const paymentMethod = readOrInitPaymentMethods().find(
            item => item.id === checkout.paymentMethodId,
        );

        if (plan === undefined || paymentMethod === undefined) {
            throw new Error(`Checkout ${checkoutId} references unknown catalog item`);
        }

        const paidAt = new Date();
        const subscription = createPaidSubscription(plan, paidAt);

        writeSubscriptionState({ subscription });

        const payment: BillingPayment = {
            id: `mock-payment-${paidAt.getTime()}`,
            paidAt: paidAt.toISOString(),
            subscriptionEndsAt: subscription.endsAt,
            price: plan.price,
            currency: plan.currency,
            subscriptionType: plan.subscriptionType,
            paymentType: paymentMethod.provider,
        };

        // Новые платежи сверху. Историю читаем через общую инициализацию:
        // результат не зависит от того, открывал ли пользователь «My payments»
        // до покупки, и учитывает MOCK_HAS_PAYMENTS
        writePayments([payment, ...readOrInitPayments()]);

        const checkouts = readCheckouts();

        checkouts[checkoutId] = { ...checkout, paid: true };
        writeCheckouts(checkouts);
    }

    return { status: 'PAID' };
};
