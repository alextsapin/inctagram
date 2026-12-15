import type { Payment } from '@/entities/payment';

export const subscriptionTypeLabels: Record<Payment['subscriptionType'], string> = {
    DAILY: 'Daily',
    WEEKLY: 'Weekly',
    MONTHLY: 'Monthly',
};

export const paymentTypeLabels: Record<Payment['paymentType'], string> = {
    STRIPE: 'Stripe',
    YOOKASSA: 'ЮKassa',
};
