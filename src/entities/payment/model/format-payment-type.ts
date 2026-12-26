const PAYMENT_TYPE_LABELS: Record<string, string> = {
    stripe: 'Stripe',
    yookassa: 'YooKassa',
};

export const formatPaymentType = (type?: unknown): string => {
    if (typeof type !== 'string' || !type.trim()) return '—';

    return Object.hasOwn(PAYMENT_TYPE_LABELS, type) ? PAYMENT_TYPE_LABELS[type] : type;
};
