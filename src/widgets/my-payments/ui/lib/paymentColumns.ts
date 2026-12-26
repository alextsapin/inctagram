import { formatPaymentType, type Payment } from '@/entities/payment';
import { formatPurchaseAmount } from '@/shared/lib';
import { formatNumericDate } from '@/shared/lib/formatDate';
import type { TableColumn } from '@/shared/ui/table';

export const paymentColumns: TableColumn<Payment>[] = [
    {
        key: 'paidAt',
        title: 'Date of Payment',
        render: payment => (payment.paidAt ? formatNumericDate(payment.paidAt) : '—'),
    },
    {
        key: 'subscriptionEndsAt',
        title: 'End date of subscription',
        render: () => '—',
    },
    {
        key: 'price',
        title: 'Price',
        align: 'right',
        render: payment => formatPurchaseAmount(payment.amount, payment.currency),
    },
    {
        key: 'subscriptionType',
        title: 'Subscription Type',
        render: payment => payment.planName.trim() || '—',
    },
    {
        key: 'paymentType',
        title: 'Payment Type',
        render: payment => formatPaymentType(payment.provider),
    },
];
