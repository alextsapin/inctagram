/* eslint-disable no-magic-numbers */

import type {
    CheckoutResponse,
    CheckoutStatusResponse,
    CreateCheckoutDto,
    CurrentSubscription,
    CurrentSubscriptionsResponse,
} from '../model/types';

// Переключатели для ручной проверки экранов, пока бэкенда нет.
// MOCK_HAS_ACTIVE_SUBSCRIPTION — есть ли активная подписка у пользователя.
// MOCK_PAYMENT_SUCCEEDS — пройдёт ли оплата успешно (иначе статус FAILED).
export const MOCK_HAS_ACTIVE_SUBSCRIPTION = true;
export const MOCK_PAYMENT_SUCCEEDS = true;

// Имитация сети: без задержки экраны не успевают показать loading-состояния
const MOCK_DELAY_MS = 400;

// Сколько «оплата обрабатывается» после возврата со страницы оплаты.
// Меньше таймаута polling в useCheckoutStatus (20 секунд), чтобы успешный
// сценарий успевал завершиться до isTimedOut.
const MOCK_PAYMENT_PROCESSING_MS = 3_000;

// Ключи sessionStorage: состояние живёт одну сессию вкладки и не теряется
// между рендерами и переходами по страницам.
const SUBSCRIPTION_KEY = 'inctagram:billing:subscription';
const CHECKOUTS_KEY = 'inctagram:billing:checkouts';

const DAY_MS = 24 * 60 * 60 * 1000;

// Длительность подписки в днях — по тарифу
const SUBSCRIPTION_DURATION_DAYS = {
    DAILY: 1,
    WEEKLY: 7,
    MONTHLY: 30,
} as const;

type MockCheckout = {
    subscriptionType: CreateCheckoutDto['subscriptionType'];
    createdAt: number;
    // Оплата уже прошла: подписку выдали один раз, повторный опрос её не меняет
    paid?: boolean;
};

type MockCheckouts = Record<string, MockCheckout>;

const delay = (ms: number): Promise<void> =>
    new Promise(resolve => {
        setTimeout(resolve, ms);
    });

const readJson = <T>(key: string): T | null => {
    const raw = sessionStorage.getItem(key);

    if (raw === null) {
        return null;
    }

    try {
        return JSON.parse(raw) as T;
    } catch {
        // Испорченное значение не должно ломать экран: считаем, что данных нет
        sessionStorage.removeItem(key);

        return null;
    }
};

const writeJson = (key: string, value: unknown): void => {
    sessionStorage.setItem(key, JSON.stringify(value));
};

const readCheckouts = (): MockCheckouts => readJson<MockCheckouts>(CHECKOUTS_KEY) ?? {};

const createMockSubscription = (
    subscriptionType: CreateCheckoutDto['subscriptionType'],
    startsAt: Date,
): CurrentSubscription => {
    const endsAt = new Date(
        startsAt.getTime() + SUBSCRIPTION_DURATION_DAYS[subscriptionType] * DAY_MS,
    );

    return {
        id: `mock-subscription-${startsAt.getTime()}`,
        subscriptionType,
        startsAt: startsAt.toISOString(),
        endsAt: endsAt.toISOString(),
        // Заполняется в withNextPaymentAt: своё следующее списание есть только
        // у последней подписки
        nextPaymentAt: null,
    };
};

// nextPaymentAt есть только у последней подписки в списке: подписка «наперёд»
// сама не продлевается, у неё нет своего следующего списания
const withNextPaymentAt = (
    items: CurrentSubscription[],
    autoRenewal: boolean,
): CurrentSubscription[] =>
    items.map((item, index) => ({
        ...item,
        nextPaymentAt: autoRenewal && index === items.length - 1 ? item.endsAt : null,
    }));

// GET /api/v1/billing/subscription
export const getMockCurrentSubscriptions =
    async (): Promise<CurrentSubscriptionsResponse> => {
        await delay(MOCK_DELAY_MS);

        const stored = readJson<CurrentSubscriptionsResponse>(SUBSCRIPTION_KEY);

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
            items: withNextPaymentAt(
                [createMockSubscription('MONTHLY', new Date())],
                true,
            ),
            autoRenewal: true,
        };

        writeJson(SUBSCRIPTION_KEY, response);

        return response;
    };

// PUT /api/v1/billing/subscription
export const updateMockAutoRenewal = async (autoRenewal: boolean): Promise<void> => {
    await delay(MOCK_DELAY_MS);

    const stored = readJson<CurrentSubscriptionsResponse>(SUBSCRIPTION_KEY);

    if (stored === null) {
        return;
    }

    writeJson(SUBSCRIPTION_KEY, {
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
        createdAt: Date.now(),
    };
    writeJson(CHECKOUTS_KEY, checkouts);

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

    // Оплата прошла: подписка появляется в sessionStorage, и следующий запрос
    // текущей подписки её увидит. Выдаём её один раз, чтобы повторный опрос
    // не сдвигал даты
    if (checkout.paid !== true) {
        const stored = readJson<CurrentSubscriptionsResponse>(SUBSCRIPTION_KEY);
        const existingItems = stored?.items ?? [];
        const lastItem = existingItems[existingItems.length - 1];
        // UC-3: если подписка уже есть, новая начинается после текущей,
        // а не с текущего момента
        const startsAt = lastItem === undefined ? new Date() : new Date(lastItem.endsAt);
        // Успешная оплата всегда включает автопродление: в Create payment
        // обязательный чекбокс «I agree»
        const autoRenewal = true;
        const checkouts = readCheckouts();

        writeJson(SUBSCRIPTION_KEY, {
            autoRenewal,
            items: withNextPaymentAt(
                [
                    ...existingItems,
                    createMockSubscription(checkout.subscriptionType, startsAt),
                ],
                autoRenewal,
            ),
        });
        checkouts[checkoutId] = { ...checkout, paid: true };
        writeJson(CHECKOUTS_KEY, checkouts);
    }

    return { status: 'PAID' };
};
