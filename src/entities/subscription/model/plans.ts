// Тарифы платного аккаунта. Значения совпадают с SubscriptionType из Swagger
// (будущий /api/v1/billing), поэтому в запросах отправляем их как есть.
export type SubscriptionType = 'DAILY' | 'WEEKLY' | 'MONTHLY';

// Способ оплаты. Пока бэкенда нет, значение уходит в мок и в будущий
// POST /api/v1/billing/checkout.
export type PaymentType = 'STRIPE' | 'PAYPAL';

export type SubscriptionPlan = {
    type: SubscriptionType;
    // Цена в долларах США
    price: number;
    // Подпись для карточки тарифа: "$10 per 1 Day"
    label: string;
};

// Порядок — как тарифы показываются на экране выбора: от самого короткого
// к самому длинному.
export const SUBSCRIPTION_PLANS: readonly SubscriptionPlan[] = [
    // eslint-disable-next-line no-magic-numbers -- цены тарифов из ТЗ
    { type: 'DAILY', price: 10, label: '$10 per 1 Day' },
    // eslint-disable-next-line no-magic-numbers -- цены тарифов из ТЗ
    { type: 'WEEKLY', price: 50, label: '$50 per 7 Days' },
    // eslint-disable-next-line no-magic-numbers -- цены тарифов из ТЗ
    { type: 'MONTHLY', price: 100, label: '$100 per month' },
];

// Подпись тарифа по его типу — для экранов, где есть только тип подписки
// (например, текущая подписка и история платежей).
export const getSubscriptionPlan = (type: SubscriptionType): SubscriptionPlan => {
    const plan = SUBSCRIPTION_PLANS.find(item => item.type === type);

    // Тип приходит из ответа бэкенда, поэтому неизвестное значение — ошибка
    // контракта, а не пользовательский ввод
    if (!plan) {
        throw new Error(`Unknown subscription type: ${type}`);
    }

    return plan;
};
