import { formatPaymentType, type Payment } from '@/entities/payment';
import { formatSubscriptionType } from '@/entities/subscription';
import { formatCurrency } from '@/shared/lib';
import { formatNumericDate } from '@/shared/lib/formatDate';
import type { TableColumn } from '@/shared/ui/table';

export const paymentColumns: TableColumn<Payment>[] = [
    {
        key: 'paidAt',
        title: 'Date of Payment',
        render: payment => formatNumericDate(payment.paidAt),
    },
    {
        key: 'subscriptionEndsAt',
        title: 'End date of subscription',
        render: payment => formatNumericDate(payment.subscriptionEndsAt),
    },
    {
        key: 'price',
        title: 'Price',
        align: 'right',
        render: payment => formatCurrency(payment.price, payment.currency),
    },
    {
        key: 'subscriptionType',
        title: 'Subscription Type',
        render: payment => formatSubscriptionType(payment.subscriptionType),
    },
    {
        key: 'paymentType',
        title: 'Payment Type',
        render: payment => formatPaymentType(payment.paymentType),
    },
];
