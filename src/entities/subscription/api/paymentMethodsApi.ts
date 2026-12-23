import { instance } from '@/shared/api';

import type { PaymentMethod } from '../model/types';

type MethodDto = { id: number; provider: string; available?: boolean };

export const paymentMethodsApi = {
    async getPaymentMethods({ signal }: { signal?: AbortSignal } = {}): Promise<{
        items: PaymentMethod[];
    }> {
        const { data } = await instance.get<MethodDto[]>(
            '/api/v1/billing/payment-methods',
            { signal },
        );
        const items: PaymentMethod[] = [];

        data.forEach(({ id, provider, available }) => {
            if (provider === 'stripe' && Number.isSafeInteger(id) && available !== false)
                items.push({ id, provider, name: 'Stripe' });
        });

        return { items };
    },
};
