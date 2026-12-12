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

export type BillingCheckout = {
    planId: string;
    paymentMethodId: string;
    createdAt: number;
    // Оплата уже прошла: подписку и платёж выдали один раз, повторный опрос
    // статуса их не дублирует
    paid?: boolean;
};

export type BillingCheckouts = Record<string, BillingCheckout>;

// eslint-disable-next-line no-magic-numbers -- миллисекунды в сутках
export const DAY_MS = 24 * 60 * 60 * 1000;

// Имитация сети: без задержки экраны не успевают показать loading-состояния
export const MOCK_DELAY_MS = 400;

// Сколько «оплата обрабатывается» после возврата со страницы оплаты.
// Ускоренная имитация реальных 5–10 минут: статус PENDING сменяется на PAID
// через несколько секунд, чтобы сценарий можно было проверить руками.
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

// Демо-каталог способов оплаты. PayPal в контракте не участвует.
export const MOCK_PAYMENT_METHODS: readonly BillingPaymentMethod[] = [
    { id: 'stripe', provider: 'STRIPE', name: 'Stripe' },
    { id: 'yookassa', provider: 'YOOKASSA', name: 'ЮКасса' },
];

// Ключи sessionStorage: состояние живёт одну сессию вкладки и не теряется
// между рендерами и переходами по страницам.
const SUBSCRIPTION_KEY = 'inctagram:billing:subscription';
const PLANS_KEY = 'inctagram:billing:plans';
const PAYMENT_METHODS_KEY = 'inctagram:billing:payment-methods';
const CHECKOUTS_KEY = 'inctagram:billing:checkouts';
const PAYMENTS_KEY = 'inctagram:billing:payments';

// Все ключи модуля — для clearBillingMocks. Чужие ключи sessionStorage
// не трогаем.
const BILLING_KEYS = [
    SUBSCRIPTION_KEY,
    PLANS_KEY,
    PAYMENT_METHODS_KEY,
    CHECKOUTS_KEY,
    PAYMENTS_KEY,
];

export const delay = (ms: number): Promise<void> =>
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

// Удаляет только ключи биллинга. Вызывается при выходе из аккаунта, чтобы
// следующий пользователь в этой вкладке не увидел чужие моковые данные.
export const clearBillingMocks = (): void => {
    BILLING_KEYS.forEach(key => {
        try {
            sessionStorage.removeItem(key);
        } catch {
            // Недоступность sessionStorage не должна мешать выходу из аккаунта
        }
    });
};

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
    readJson<BillingSubscriptionState>(SUBSCRIPTION_KEY);

export const writeSubscriptionState = (state: BillingSubscriptionState): void => {
    writeJson(SUBSCRIPTION_KEY, state);
};

const createInitialSubscription = (): BillingSubscription => {
    const startsAt = new Date();
    const plan = MOCK_PLANS.find(item => item.subscriptionType === 'MONTHLY');
    const durationDays = plan?.durationDays ?? MOCK_PLANS[0].durationDays;
    const endsAt = new Date(startsAt.getTime() + durationDays * DAY_MS);

    return {
        id: `mock-subscription-${startsAt.getTime()}`,
        planId: plan?.id ?? 'monthly',
        status: 'ACTIVE',
        startsAt: startsAt.toISOString(),
        endsAt: endsAt.toISOString(),
        nextPaymentAt: endsAt.toISOString(),
        canCancel: true,
    };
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

// --- Checkout'ы ---

export const readCheckouts = (): BillingCheckouts =>
    readJson<BillingCheckouts>(CHECKOUTS_KEY) ?? {};

export const writeCheckouts = (checkouts: BillingCheckouts): void => {
    writeJson(CHECKOUTS_KEY, checkouts);
};

// --- История платежей ---

export const readPayments = (): BillingPayment[] | null =>
    readJson<BillingPayment[]>(PAYMENTS_KEY);

export const writePayments = (payments: BillingPayment[]): void => {
    writeJson(PAYMENTS_KEY, payments);
};

// Единая точка инициализации истории платежей: и getMyPayments, и успешная
// оплата читают историю через неё, поэтому результат не зависит от того,
// открывал ли пользователь «My payments» до покупки.
export const readOrInitPayments = (): BillingPayment[] => {
    const stored = readPayments();

    if (stored !== null) {
        return stored;
    }

    const initial = MOCK_HAS_PAYMENTS ? createInitialPayments() : [];

    writePayments(initial);

    return initial;
};

// Стартовая история платежей: генерируется один раз и кладётся в sessionStorage,
// дальше новые платежи добавляются в начало списка.
// Упрощение для мока, не бизнес-правило: STRIPE → USD, YOOKASSA → RUB.
// Пример документа показывает USD/Stripe и RUB/ЮКасса в одной истории.
export const createInitialPayments = (): BillingPayment[] => {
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
