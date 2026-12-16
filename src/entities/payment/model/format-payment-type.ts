import { Payment } from '@/entities/payment';

export type PaymentType = Payment['paymentType'];

const PAYMENT_TYPE_LABELS: Record<PaymentType, string> = {
    STRIPE: 'Stripe',
    YOOKASSA: 'ЮКасса',
};

export const formatPaymentType = (type?: unknown): string => {
    if (typeof type !== 'string' || !type.trim()) return '—';

    return Object.hasOwn(PAYMENT_TYPE_LABELS, type)
        ? PAYMENT_TYPE_LABELS[type as PaymentType]
        : type;
};
