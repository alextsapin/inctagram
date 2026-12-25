import { instance } from '@/shared/api';

import type { PaymentMethod } from '../model/types';

import type { PaymentMethodResponseDto } from './dto';

export const paymentMethodsApi = {
    async getPaymentMethods({ signal }: { signal?: AbortSignal } = {}): Promise<{
        items: PaymentMethod[];
    }> {
        const { data } = await instance.get<PaymentMethodResponseDto[]>(
            '/api/v1/billing/payment-methods',
            { signal },
        );
        const items: PaymentMethod[] = [];

        data.forEach(({ id, method }) => {
            if (!Number.isSafeInteger(id)) return;
            if (method === 'Stripe') items.push({ id, provider: 'stripe', name: method });
            if (method === 'YooKassa' || method === 'ЮКасса')
                items.push({ id, provider: 'yookassa', name: 'YooKassa' });
        });

        return { items };
    },
};
