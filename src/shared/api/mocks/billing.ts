// Общее состояние моков биллинга. Внутренняя деталь реализации: не входит
// в публичный API `@/shared/api` и не должна использоваться экранами.
//
// Здесь лежит всё, что нужно и подпискам, и платежам: успешная оплата — одно
// событие, поэтому подписка и запись платежа создаются вместе, в одном месте.
// Сущности `entities/subscription` и `entities/payment` обращаются сюда и не
// импортируют внутренности друг друга.

export type BillingSubscriptionType = 'DAILY' | 'WEEKLY' | 'MONTHLY';
export type BillingPaymentType = 'STRIPE' | 'YOOKASSA';
export type BillingSubscriptionStatus = 'ACTIVE' | 'CANCELLED';

// Каталог тарифов. Совпадает по форме с Plan из entities/subscription,
// но shared не может импортировать entities.
export type BillingPlan = {
    id: string;
    subscriptionType: BillingSubscriptionType;
    durationDays: number;
    price: number;
    currency: string;
};

// Каталог способов оплаты. Совпадает по форме с PaymentMethod из
// entities/subscription.
export type BillingPaymentMethod = {
    id: string;
    provider: BillingPaymentType;
    name: string;
};

// Одна подписка. Совпадает по форме с CurrentSubscription из
// entities/subscription, но shared не может импортировать entities.
export type BillingSubscription = {
    id: string;
    planId: string;
    status: BillingSubscriptionStatus;
    startsAt: string;
    endsAt: string;
    nextPaymentAt: string | null;
    canCancel: boolean;
};

export type BillingSubscriptionState = {
    subscription: BillingSubscription | null;
};

// Одна запись истории платежей. Совпадает по форме с Payment из
// entities/payment.
export type BillingPayment = {
    id: string;
    paidAt: string;
    subscriptionEndsAt: string;
    price: number;
    currency: string;
    subscriptionType: BillingSubscriptionType;
    paymentType: BillingPaymentType;
};

type PurchaseSnapshot = Readonly<{
    planId: string;
    subscriptionType: BillingSubscriptionType;
    durationDays: number;
    price: number;
    currency: string;
    paymentMethodId: string;
    provider: BillingPaymentType;
}>;

type FinalCheckoutStatus = 'PAID' | 'FAILED';
type BillingCheckoutStatus = 'PENDING' | FinalCheckoutStatus;

type BillingCheckout = {
    attemptId?: string;
    purchase: PurchaseSnapshot | null;
    settlesAt: number;
    result: FinalCheckoutStatus;
    status: BillingCheckoutStatus;
};

type LegacyCheckout = {
    createdAt: number;
    paid?: boolean;
};

type BillingState = {
    checkouts: Record<string, BillingCheckout>;
    subscription?: BillingSubscriptionState;
    payments?: BillingPayment[];
};

type CheckoutListener = (event: {
    type: 'payment.status.changed';
    checkoutId: string;
    status: FinalCheckoutStatus;
}) => void;

// eslint-disable-next-line no-magic-numbers -- миллисекунды в сутках
const DAY_MS = 24 * 60 * 60 * 1000;

// Имитация сети: без задержки экраны не успевают показать loading-состояния
const MOCK_DELAY_MS = 400;

// Задержка симуляции результата платежа после создания checkout.
export const MOCK_PAYMENT_PROCESSING_MS = 3_000;

// Сколько платежей в стартовой истории: 55 записей — это 6 страниц по 10
export const MOCK_PAYMENTS_COUNT = 55;

// Переключатели начального состояния. Задают только стартовое состояние:
// после оплаты данные лежат в sessionStorage и возвращаются независимо от них.
export const MOCK_HAS_SUBSCRIPTION = true;
export const MOCK_HAS_PLANS = true;
export const MOCK_HAS_PAYMENT_METHODS = true;
export const MOCK_HAS_PAYMENTS = true;

// Демо-каталог тарифов: $10/1 день, $50/7 дней, $100/месяц.
// Цены живут только здесь, в рабочей логике их нет.
export const MOCK_PLANS: readonly BillingPlan[] = [
    // eslint-disable-next-line no-magic-numbers -- демо-цены из ТЗ
    {
        id: 'daily',
        subscriptionType: 'DAILY',
        durationDays: 1,
        price: 10,
        currency: 'USD',
    },
    // eslint-disable-next-line no-magic-numbers -- демо-цены из ТЗ
    {
        id: 'weekly',
        subscriptionType: 'WEEKLY',
        durationDays: 7,
        price: 50,
        currency: 'USD',
    },
    // eslint-disable-next-line no-magic-numbers -- демо-цены из ТЗ
    {
        id: 'monthly',
        subscriptionType: 'MONTHLY',
        durationDays: 30,
        price: 100,
        currency: 'USD',
    },
];

// Демо-каталог способов оплаты.
export const MOCK_PAYMENT_METHODS: readonly BillingPaymentMethod[] = [
    { id: 'stripe', provider: 'STRIPE', name: 'Stripe' },
    { id: 'yookassa', provider: 'YOOKASSA', name: 'ЮКасса' },
];

// Ключи sessionStorage: состояние живёт одну сессию вкладки и не теряется
// между рендерами и переходами по страницам.
const OWNER_KEY = 'inctagram:billing:owner';
const STATE_KEY = 'inctagram:billing:state';
const PLANS_KEY = 'inctagram:billing:plans';
const PAYMENT_METHODS_KEY = 'inctagram:billing:payment-methods';
const LEGACY_SUBSCRIPTION_KEY = 'inctagram:billing:subscription';
const LEGACY_CHECKOUTS_KEY = 'inctagram:billing:checkouts';
const LEGACY_PAYMENTS_KEY = 'inctagram:billing:payments';

// Все ключи модуля — для clearBillingMocks. Чужие ключи sessionStorage
// не трогаем.
const BILLING_KEYS = [
    OWNER_KEY,
    STATE_KEY,
    PLANS_KEY,
    PAYMENT_METHODS_KEY,
    LEGACY_SUBSCRIPTION_KEY,
    LEGACY_CHECKOUTS_KEY,
    LEGACY_PAYMENTS_KEY,
];

let billingSession = new AbortController();
const checkoutTimers = new Map<string, ReturnType<typeof setTimeout>>();
const checkoutListeners = new Set<CheckoutListener>();
const storageCache = new Map<string, string | null>();
const unsyncedKeys = new Set<string>();

export const runBillingMock = async <T>(
    operation: () => T,
    requestSignal?: AbortSignal,
): Promise<T> => {
    const sessionSignal = billingSession.signal;
    const signals = requestSignal ? [sessionSignal, requestSignal] : [sessionSignal];
    const checkForAbort = (): void => {
        const abortedSignal = signals.find(signal => signal.aborted);

        if (abortedSignal) throw abortedSignal.reason;
    };

    checkForAbort();

    await new Promise<void>((resolve, reject) => {
        function stopListening(): void {
            signals.forEach(signal => signal.removeEventListener('abort', onAbort));
        }

        function onAbort(event: Event): void {
            clearTimeout(timer);
            stopListening();
            reject((event.currentTarget as AbortSignal).reason);
        }

        const timer = setTimeout(() => {
            stopListening();
            resolve();
        }, MOCK_DELAY_MS);

        signals.forEach(signal =>
            signal.addEventListener('abort', onAbort, { once: true }),
        );
    });

    checkForAbort();

    return operation();
};

const writeStorage = (key: string, raw: string | null): void => {
    storageCache.set(key, raw);

    try {
        if (raw === null) {
            sessionStorage.removeItem(key);
        } else {
            sessionStorage.setItem(key, raw);
        }

        unsyncedKeys.delete(key);
    } catch {
        // При восстановлении доступа сохраняем последнее значение из памяти.
        unsyncedKeys.add(key);
    }
};

const readStorage = (key: string): string | null => {
    const cached = storageCache.get(key) ?? null;

    if (unsyncedKeys.has(key)) {
        writeStorage(key, cached);

        return cached;
    }

    try {
        const raw = sessionStorage.getItem(key);

        storageCache.set(key, raw);

        return raw;
    } catch {
        return cached;
    }
};

const readJson = <T>(key: string): T | null => {
    const raw = readStorage(key);

    if (raw === null) {
        return null;
    }

    try {
        return JSON.parse(raw) as T;
    } catch {
        // Испорченное значение не должно ломать экран: считаем, что данных нет
        writeStorage(key, null);

        return null;
    }
};

const writeJson = (key: string, value: unknown): void => {
    writeStorage(key, JSON.stringify(value));
};

// Удаляет только ключи биллинга. Вызывается при выходе из аккаунта, чтобы
// следующий пользователь в этой вкладке не увидел чужие моковые данные.
export const clearBillingMocks = (): void => {
    billingSession.abort();
    billingSession = new AbortController();
    checkoutTimers.forEach(timer => clearTimeout(timer));
    checkoutTimers.clear();
    checkoutListeners.clear();
    BILLING_KEYS.forEach(key => writeStorage(key, null));
};

export const getBillingMockOwner = (): string | null => readJson<string>(OWNER_KEY);
export const setBillingMockOwner = (userId: string): void => writeJson(OWNER_KEY, userId);

const readBillingState = (): BillingState => {
    const stored = readJson<BillingState>(STATE_KEY);

    if (stored !== null) {
        return stored;
    }

    const legacyCheckouts =
        readJson<Record<string, LegacyCheckout>>(LEGACY_CHECKOUTS_KEY);
    const checkouts = Object.fromEntries(
        Object.entries(legacyCheckouts ?? {}).map(([id, checkout]) => {
            const migrated: BillingCheckout = {
                // У старых незавершённых checkout отсутствуют параметры покупки.
                purchase: null,
                settlesAt: checkout.createdAt + MOCK_PAYMENT_PROCESSING_MS,
                result: 'FAILED',
                status: checkout.paid ? 'PAID' : 'PENDING',
            };

            return [id, migrated];
        }),
    );

    return {
        checkouts,
        subscription:
            readJson<BillingSubscriptionState>(LEGACY_SUBSCRIPTION_KEY) ?? undefined,
        payments: readJson<BillingPayment[]>(LEGACY_PAYMENTS_KEY) ?? undefined,
    };
};

const writeBillingState = (state: BillingState): void => writeJson(STATE_KEY, state);

// --- Каталог тарифов ---

export const readPlans = (): BillingPlan[] | null => readJson<BillingPlan[]>(PLANS_KEY);

export const writePlans = (plans: BillingPlan[]): void => {
    writeJson(PLANS_KEY, plans);
};

// Единая точка инициализации каталога: и экран выбора тарифа, и checkout
// читают каталог через неё, поэтому результат не зависит от порядка вызовов.
export const readOrInitPlans = (): BillingPlan[] => {
    const stored = readPlans();

    if (stored !== null) {
        return stored;
    }

    const initial = MOCK_HAS_PLANS ? [...MOCK_PLANS] : [];

    writePlans(initial);

    return initial;
};

// --- Каталог способов оплаты ---

export const readPaymentMethods = (): BillingPaymentMethod[] | null =>
    readJson<BillingPaymentMethod[]>(PAYMENT_METHODS_KEY);

export const writePaymentMethods = (methods: BillingPaymentMethod[]): void => {
    writeJson(PAYMENT_METHODS_KEY, methods);
};

export const readOrInitPaymentMethods = (): BillingPaymentMethod[] => {
    const stored = readPaymentMethods();

    if (stored !== null) {
        return stored;
    }

    const initial = MOCK_HAS_PAYMENT_METHODS ? [...MOCK_PAYMENT_METHODS] : [];

    writePaymentMethods(initial);

    return initial;
};

// --- Подписка ---

// Неинициализирующее чтение: нужно мутациям (отмена), которые не должны
// лениво создавать подписку, которой не было.
export const readSubscriptionState = (): BillingSubscriptionState | null =>
    readBillingState().subscription ?? null;

export const writeSubscriptionState = (state: BillingSubscriptionState): void => {
    writeBillingState({ ...readBillingState(), subscription: state });
};

export const isSubscriptionExpired = (subscription: BillingSubscription): boolean =>
    Date.now() >= Date.parse(subscription.endsAt);

const createSubscription = (
    id: string,
    planId: string,
    durationDays: number,
    startsAt: Date,
): BillingSubscription => {
    const endsAt = new Date(startsAt.getTime() + durationDays * DAY_MS).toISOString();

    return {
        id: `mock-subscription-${id}`,
        planId,
        status: 'ACTIVE',
        startsAt: startsAt.toISOString(),
        endsAt,
        nextPaymentAt: endsAt,
        canCancel: true,
    };
};

const createInitialSubscription = (): BillingSubscription => {
    const startsAt = new Date();
    const plan =
        MOCK_PLANS.find(item => item.subscriptionType === 'MONTHLY') ?? MOCK_PLANS[0];

    return createSubscription(
        String(startsAt.getTime()),
        plan.id,
        plan.durationDays,
        startsAt,
    );
};

// Единая точка инициализации подписки — симметрично readOrInitPayments.
// Переключатель MOCK_HAS_SUBSCRIPTION задаёт только начальное состояние:
// после оплаты подписка лежит в sessionStorage и возвращается независимо от него.
export const readOrInitSubscription = (): BillingSubscriptionState => {
    const stored = readSubscriptionState();

    if (stored !== null) {
        return stored;
    }

    const initial: BillingSubscriptionState = {
        subscription: MOCK_HAS_SUBSCRIPTION ? createInitialSubscription() : null,
    };

    writeSubscriptionState(initial);

    return initial;
};

// --- История платежей ---

// Стартовая история платежей: генерируется один раз и кладётся в sessionStorage,
// дальше новые платежи добавляются в начало списка.
// Упрощение для мока, не бизнес-правило: STRIPE → USD, YOOKASSA → RUB.
// Пример документа показывает USD/Stripe и RUB/ЮКасса в одной истории.
const getInitialPayments = (): BillingPayment[] => {
    if (!MOCK_HAS_PAYMENTS) {
        return [];
    }

    const subscriptionTypes: readonly BillingSubscriptionType[] = [
        'DAILY',
        'WEEKLY',
        'MONTHLY',
    ];
    const paymentTypes: readonly BillingPaymentType[] = ['STRIPE', 'YOOKASSA'];

    return Array.from({ length: MOCK_PAYMENTS_COUNT }, (_, index) => {
        const subscriptionType = subscriptionTypes[index % subscriptionTypes.length];
        const paymentType = paymentTypes[index % paymentTypes.length];
        const plan = MOCK_PLANS.find(item => item.subscriptionType === subscriptionType);
        const durationDays = plan?.durationDays ?? 1;
        // Свежие платежи сверху: каждый следующий на день старше
        const paidAt = new Date(Date.now() - index * DAY_MS);

        return {
            id: `mock-payment-${index + 1}`,
            paidAt: paidAt.toISOString(),
            subscriptionEndsAt: new Date(
                paidAt.getTime() + durationDays * DAY_MS,
            ).toISOString(),
            price: plan?.price ?? 0,
            currency: paymentType === 'STRIPE' ? 'USD' : 'RUB',
            subscriptionType,
            paymentType,
        };
    });
};

export const readOrInitPayments = (): BillingPayment[] => {
    const state = readBillingState();

    if (state.payments !== undefined) {
        return state.payments;
    }

    const initial = getInitialPayments();

    writeBillingState({ ...state, payments: initial });

    return initial;
};

const publishCheckoutStatus = (checkoutId: string, status: FinalCheckoutStatus): void => {
    const event = { type: 'payment.status.changed' as const, checkoutId, status };
    const sessionSignal = billingSession.signal;
    const listeners = [...checkoutListeners];

    queueMicrotask(() => {
        listeners.forEach(listener => {
            if (sessionSignal.aborted || !checkoutListeners.has(listener)) {
                return;
            }

            try {
                listener(event);
            } catch (error) {
                // Остальные подписчики получат событие при ошибке обработчика.
                // eslint-disable-next-line no-console
                console.error('Billing mock event listener failed', error);
            }
        });
    });
};

// Таймер и запрос статуса используют один переход. Подписка, платёж
// и финальный статус сохраняются одним обновлением до отправки события.
const settleCheckout = (
    checkoutId: string,
    state: BillingState,
    checkout: BillingCheckout,
): BillingCheckoutStatus => {
    if (checkout.status !== 'PENDING' || Date.now() < checkout.settlesAt) {
        return checkout.status;
    }

    const timer = checkoutTimers.get(checkoutId);

    if (timer !== undefined) {
        clearTimeout(timer);
        checkoutTimers.delete(checkoutId);
    }

    const { purchase } = checkout;
    const current = state.subscription?.subscription;
    let status: FinalCheckoutStatus = 'FAILED';

    if (
        checkout.result === 'PAID' &&
        purchase &&
        (!current || isSubscriptionExpired(current))
    ) {
        const paidAt = new Date();
        const subscription = createSubscription(
            checkoutId,
            purchase.planId,
            purchase.durationDays,
            paidAt,
        );
        const payment: BillingPayment = {
            id: `mock-payment-${checkoutId}`,
            paidAt: paidAt.toISOString(),
            subscriptionEndsAt: subscription.endsAt,
            price: purchase.price,
            currency: purchase.currency,
            subscriptionType: purchase.subscriptionType,
            paymentType: purchase.provider,
        };

        state.subscription = { subscription };
        state.payments = [payment, ...(state.payments ?? getInitialPayments())];
        status = 'PAID';
    }

    state.checkouts[checkoutId] = { ...checkout, status };
    writeBillingState(state);
    publishCheckoutStatus(checkoutId, status);

    return status;
};

const scheduleCheckout = (checkoutId: string, checkout: BillingCheckout): void => {
    if (checkout.status !== 'PENDING' || checkoutTimers.has(checkoutId)) {
        return;
    }

    const sessionSignal = billingSession.signal;
    const timer = setTimeout(() => {
        if (sessionSignal.aborted) {
            return;
        }

        checkoutTimers.delete(checkoutId);
        reconcileCheckout(checkoutId);
    }, Math.max(0, checkout.settlesAt - Date.now()));

    checkoutTimers.set(checkoutId, timer);
};

function reconcileCheckout(checkoutId: string): BillingCheckoutStatus | undefined {
    const state = readBillingState();

    if (!Object.hasOwn(state.checkouts, checkoutId)) {
        return undefined;
    }

    const checkout = state.checkouts[checkoutId];
    const status = settleCheckout(checkoutId, state, checkout);

    if (status === 'PENDING') {
        scheduleCheckout(checkoutId, checkout);
    }

    return status;
}

const resumePendingCheckouts = (state: BillingState): void => {
    Object.entries(state.checkouts).forEach(([checkoutId, checkout]) => {
        scheduleCheckout(checkoutId, checkout);
    });
};

const CHECKOUT_ID_WORDS = 4;

export const createBillingCheckout = (
    plan: BillingPlan,
    method: BillingPaymentMethod,
    paymentSucceeds: boolean,
    attemptId?: string,
): string => {
    const state = readBillingState();

    if (Object.values(state.checkouts).some(checkout => checkout.status === 'PENDING')) {
        resumePendingCheckouts(state);

        throw new Error('A checkout is already pending');
    }

    const randomId = crypto.getRandomValues(new Uint32Array(CHECKOUT_ID_WORDS)).join('-');
    const checkoutId = `mock-checkout-${randomId}`;
    const checkout: BillingCheckout = {
        attemptId,
        purchase: {
            planId: plan.id,
            subscriptionType: plan.subscriptionType,
            durationDays: plan.durationDays,
            price: plan.price,
            currency: plan.currency,
            paymentMethodId: method.id,
            provider: method.provider,
        },
        settlesAt: Date.now() + MOCK_PAYMENT_PROCESSING_MS,
        result: paymentSucceeds ? 'PAID' : 'FAILED',
        status: 'PENDING',
    };

    state.checkouts[checkoutId] = checkout;
    writeBillingState(state);
    scheduleCheckout(checkoutId, checkout);

    return checkoutId;
};

export function findBillingCheckout(
    attemptId: string,
): { kind: 'found'; checkoutId: string } | { kind: 'absent' | 'unavailable' } {
    const checkouts = Object.entries(readBillingState().checkouts);
    const match = checkouts.find(([, checkout]) => checkout.attemptId === attemptId);

    if (match) return { kind: 'found', checkoutId: match[0] };
    // An older pending checkout might have been created without a correlation ID.
    if (checkouts.some(([, checkout]) => checkout.status === 'PENDING'))
        return { kind: 'unavailable' };

    return { kind: 'absent' };
}

export const readCheckoutStatus = (checkoutId: string): BillingCheckoutStatus => {
    const status = reconcileCheckout(checkoutId);

    if (status === undefined) {
        throw new Error(`Checkout ${checkoutId} not found`);
    }

    return status;
};

export const subscribeToBillingMock = (listener: CheckoutListener): (() => void) => {
    const sessionSignal = billingSession.signal;

    checkoutListeners.add(listener);
    resumePendingCheckouts(readBillingState());

    return () => {
        if (!sessionSignal.aborted) {
            checkoutListeners.delete(listener);
        }
    };
};
