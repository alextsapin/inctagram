import {
    createBillingCheckout,
    isSubscriptionExpired,
    readCheckoutStatus,
    readOrInitPaymentMethods,
    readOrInitPlans,
    readOrInitSubscription,
    readSubscriptionState,
    runBillingMock,
    writeSubscriptionState,
    type BillingPlan,
} from '@/shared/api/mocks/billing';

import { CheckoutCreationRejected } from '../model/checkoutCreation';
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
export const getMockPlans = (): Promise<{ items: Plan[] }> =>
    runBillingMock(() => ({ items: readOrInitPlans().map(toPlan) }));

// GET /api/v1/billing/payment-methods
// ЧЕРНОВИК: документ допускает зависимость методов оплаты от тарифа, но
// в демо-каталоге все методы доступны для всех тарифов, поэтому planId
// пока ни на что не влияет — просто принимается и игнорируется. Когда
// появится реальная зависимость (или бэкенд подтвердит, что её нет),
// эту заглушку нужно будет заменить настоящей фильтрацией.
export const getMockPaymentMethods = (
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

    return runBillingMock(() => ({
        items: readOrInitPaymentMethods().map(toPaymentMethod),
    }));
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

    if (isSubscriptionExpired(subscription)) {
        writeSubscriptionState({ subscription: null });

        return { subscription: null, canPurchase: true };
    }

    // ЧЕРНОВИК: canPurchase становится true только когда подписки нет.
    // Отмена (status: CANCELLED, но endsAt ещё не наступил) покупку
    // немедленно не разблокирует.
    return { subscription, canPurchase: false };
};

// GET /api/v1/billing/subscription
export const getMockCurrentSubscription = (): Promise<CurrentSubscriptionResponse> =>
    runBillingMock(readCurrentSubscriptionResponse);

// POST /api/v1/billing/subscription/cancel
// Мутация не создаёт подписку, которой не было: читаем состояние без
// инициализации, иначе отмена как первый вызов биллинга молча
// материализовала бы демо-подписку и тут же её отменила.
export const cancelMockSubscription = (): Promise<void> =>
    runBillingMock(() => {
        const subscription = readSubscriptionState()?.subscription;

        if (
            MOCK_CANCEL_SUBSCRIPTION_FAILS ||
            !subscription ||
            isSubscriptionExpired(subscription)
        ) {
            throw new Error('Subscription cannot be cancelled');
        }

        if (subscription.status === 'CANCELLED') {
            return;
        }

        if (!subscription.canCancel) {
            throw new Error('Subscription cannot be cancelled');
        }

        // В моках доступ сохраняется до конца оплаченного периода.
        writeSubscriptionState({
            subscription: {
                ...subscription,
                status: 'CANCELLED',
                nextPaymentAt: null,
                canCancel: false,
            },
        });
    });

// POST /api/v1/billing/checkout
export const createMockCheckout = (
    dto: CreateCheckoutDto,
    attemptId?: string,
    signal?: AbortSignal,
): Promise<CheckoutResponse> =>
    runBillingMock(() => {
        const plan = readOrInitPlans().find(item => item.id === dto.planId);

        if (plan === undefined) {
            throw new CheckoutCreationRejected(`Unknown plan: ${dto.planId}`);
        }

        const paymentMethod = readOrInitPaymentMethods().find(
            item => item.id === dto.paymentMethodId,
        );

        if (paymentMethod === undefined) {
            throw new CheckoutCreationRejected(
                `Unknown payment method: ${dto.paymentMethodId}`,
            );
        }

        if (!readCurrentSubscriptionResponse().canPurchase) {
            throw new CheckoutCreationRejected('Subscription purchase is not available');
        }

        const checkoutId = createBillingCheckout(
            plan,
            paymentMethod,
            MOCK_PAYMENT_SUCCEEDS,
            attemptId,
        );

        return { checkoutId, checkoutUrl: `/mock-checkout/${checkoutId}` };
    }, signal);

// GET /api/v1/billing/checkout/{checkoutId}
export const getMockCheckoutStatus = (
    checkoutId: string,
    signal?: AbortSignal,
): Promise<CheckoutStatusResponse> =>
    runBillingMock(() => ({ status: readCheckoutStatus(checkoutId) }), signal);
