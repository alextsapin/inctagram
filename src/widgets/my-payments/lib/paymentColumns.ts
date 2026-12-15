import type { Payment } from '@/entities/payment';
import { formatNumericDate } from '@/shared/lib/formatDate';
import type { TableColumn } from '@/shared/ui/table';

import { paymentTypeLabels, subscriptionTypeLabels } from './paymentLabels';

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
        render: payment => `$${payment.price}`,
    },
    {
        key: 'subscriptionType',
        title: 'Subscription Type',
        render: payment => subscriptionTypeLabels[payment.subscriptionType],
    },
    {
        key: 'paymentType',
        title: 'Payment Type',
        render: payment => paymentTypeLabels[payment.paymentType],
    },
];
