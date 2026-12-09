// Общее состояние моков биллинга. Внутренняя деталь реализации: не входит
// в публичный API `@/shared/api` и не должна использоваться экранами.
//
// Здесь лежит всё, что нужно и подпискам, и платежам: успешная оплата — одно
// событие, поэтому подписка и запись платежа создаются вместе, в одном месте.
// Сущности `entities/subscription` и `entities/payment` обращаются сюда и не
// импортируют внутренности друг друга.

export type BillingSubscriptionType = 'DAILY' | 'WEEKLY' | 'MONTHLY';
export type BillingPaymentType = 'STRIPE' | 'PAYPAL';

// Одна подписка. Совпадает по форме с CurrentSubscription из
// entities/subscription, но shared не может импортировать entities.
export type BillingSubscription = {
    id: string;
    subscriptionType: BillingSubscriptionType;
    startsAt: string;
    endsAt: string;
    nextPaymentAt: string | null;
};

export type BillingSubscriptionsState = {
    items: BillingSubscription[];
    autoRenewal: boolean;
};

// Одна запись истории платежей. Совпадает по форме с Payment из
// entities/payment.
export type BillingPayment = {
    id: string;
    paidAt: string;
    subscriptionEndsAt: string;
    price: number;
    subscriptionType: BillingSubscriptionType;
    paymentType: BillingPaymentType;
};

export type BillingCheckout = {
    subscriptionType: BillingSubscriptionType;
    paymentType: BillingPaymentType;
    createdAt: number;
    // Оплата уже прошла: подписку и платёж выдали один раз, повторный опрос
    // статуса их не дублирует
    paid?: boolean;
};

export type BillingCheckouts = Record<string, BillingCheckout>;

// Длительность подписки в днях — по тарифу. Одна константа на подписку
// и на платёж: даты не могут разойтись.
export const SUBSCRIPTION_DURATION_DAYS: Record<BillingSubscriptionType, number> = {
    DAILY: 1,
    WEEKLY: 7,
    MONTHLY: 30,
};

// eslint-disable-next-line no-magic-numbers -- миллисекунды в сутках
export const DAY_MS = 24 * 60 * 60 * 1000;

// Имитация сети: без задержки экраны не успевают показать loading-состояния
export const MOCK_DELAY_MS = 400;

// Сколько «оплата обрабатывается» после возврата со страницы оплаты.
// Меньше таймаута polling в useCheckoutStatus (20 секунд), чтобы успешный
// сценарий успевал завершиться до isTimedOut.
export const MOCK_PAYMENT_PROCESSING_MS = 3_000;

// Сколько платежей в стартовой истории: 55 записей — это 6 страниц по 10
export const MOCK_PAYMENTS_COUNT = 55;

// Переключатель активной подписки: задаёт только начальное состояние.
// Живёт здесь по той же причине, что и MOCK_HAS_PAYMENTS: начальное состояние
// читают и экран подписки, и успешная оплата.
export const MOCK_HAS_ACTIVE_SUBSCRIPTION = true;

// Переключатель пустой истории платежей — для проверки empty-состояния.
// Живёт здесь, а не в entities/payment: историю инициализируют и платежи,
// и успешная оплата в подписках, поведение должно быть одинаковым.
export const MOCK_HAS_PAYMENTS = true;

// Ключи sessionStorage: состояние живёт одну сессию вкладки и не теряется
// между рендерами и переходами по страницам.
const SUBSCRIPTION_KEY = 'inctagram:billing:subscription';
const CHECKOUTS_KEY = 'inctagram:billing:checkouts';
const PAYMENTS_KEY = 'inctagram:billing:payments';

// Все ключи модуля — для clearBillingMocks. Чужие ключи sessionStorage
// не трогаем.
const BILLING_KEYS = [SUBSCRIPTION_KEY, CHECKOUTS_KEY, PAYMENTS_KEY];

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

export const readSubscriptions = (): BillingSubscriptionsState | null =>
    readJson<BillingSubscriptionsState>(SUBSCRIPTION_KEY);

// Единая точка инициализации подписок — симметрично readOrInitPayments.
// Переключатель MOCK_HAS_ACTIVE_SUBSCRIPTION задаёт только начальное состояние:
// после оплаты подписка лежит в sessionStorage и возвращается независимо от него.
export const readOrInitSubscriptions = (): BillingSubscriptionsState => {
    const stored = readSubscriptions();

    if (stored !== null) {
        return stored;
    }

    const initial: BillingSubscriptionsState = MOCK_HAS_ACTIVE_SUBSCRIPTION
        ? {
              items: withNextPaymentAt([createSubscription('MONTHLY', new Date())], true),
              autoRenewal: true,
          }
        : { items: [], autoRenewal: false };

    writeSubscriptions(initial);

    return initial;
};

export const writeSubscriptions = (state: BillingSubscriptionsState): void => {
    writeJson(SUBSCRIPTION_KEY, state);
};

export const readCheckouts = (): BillingCheckouts =>
    readJson<BillingCheckouts>(CHECKOUTS_KEY) ?? {};

export const writeCheckouts = (checkouts: BillingCheckouts): void => {
    writeJson(CHECKOUTS_KEY, checkouts);
};

export const readPayments = (): BillingPayment[] | null =>
    readJson<BillingPayment[]>(PAYMENTS_KEY);

export const writePayments = (payments: BillingPayment[]): void => {
    writeJson(PAYMENTS_KEY, payments);
};

// Единая точка инициализации истории платежей: и getMyPayments, и успешная
// оплата читают историю через неё, поэтому результат не зависит от того,
// открывал ли пользователь «My payments» до покупки.
// Цену передаёт вызывающая сторона: shared не может импортировать
// entities/subscription, где лежит таблица тарифов.
export const readOrInitPayments = (
    getPrice: (subscriptionType: BillingSubscriptionType) => number,
): BillingPayment[] => {
    const stored = readPayments();

    if (stored !== null) {
        return stored;
    }

    const initial = MOCK_HAS_PAYMENTS ? createInitialPayments(getPrice) : [];

    writePayments(initial);

    return initial;
};

// nextPaymentAt есть только у последней подписки в списке: подписка «наперёд»
// сама не продлевается, у неё нет своего следующего списания
export const withNextPaymentAt = (
    items: BillingSubscription[],
    autoRenewal: boolean,
): BillingSubscription[] =>
    items.map((item, index) => ({
        ...item,
        nextPaymentAt: autoRenewal && index === items.length - 1 ? item.endsAt : null,
    }));

export const createSubscription = (
    subscriptionType: BillingSubscriptionType,
    startsAt: Date,
): BillingSubscription => {
    const endsAt = new Date(
        startsAt.getTime() + SUBSCRIPTION_DURATION_DAYS[subscriptionType] * DAY_MS,
    );

    return {
        id: `mock-subscription-${startsAt.getTime()}`,
        subscriptionType,
        startsAt: startsAt.toISOString(),
        endsAt: endsAt.toISOString(),
        nextPaymentAt: null,
    };
};

// Стартовая история платежей: генерируется один раз и кладётся в sessionStorage,
// дальше новые платежи добавляются в начало списка.
// Цену передаёт вызывающая сторона: shared не может импортировать
// entities/subscription, где лежит таблица тарифов.
export const createInitialPayments = (
    getPrice: (subscriptionType: BillingSubscriptionType) => number,
): BillingPayment[] => {
    const subscriptionTypes: readonly BillingSubscriptionType[] = [
        'DAILY',
        'WEEKLY',
        'MONTHLY',
    ];
    const paymentTypes: readonly BillingPaymentType[] = ['STRIPE', 'PAYPAL'];

    return Array.from({ length: MOCK_PAYMENTS_COUNT }, (_, index) => {
        const subscriptionType = subscriptionTypes[index % subscriptionTypes.length];
        const paymentType = paymentTypes[index % paymentTypes.length];
        // Свежие платежи сверху: каждый следующий на день старше
        const paidAt = new Date(Date.now() - index * DAY_MS);

        return {
            id: `mock-payment-${index + 1}`,
            paidAt: paidAt.toISOString(),
            subscriptionEndsAt: new Date(
                paidAt.getTime() + SUBSCRIPTION_DURATION_DAYS[subscriptionType] * DAY_MS,
            ).toISOString(),
            price: getPrice(subscriptionType),
            subscriptionType,
            paymentType,
        };
    });
};
