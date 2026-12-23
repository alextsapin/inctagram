import { instance } from '@/shared/api';

import type { Plan } from '../model/types';

type PlanDto = {
    id: number;
    name: string;
    durationDays: number;
    amount: number;
    currency: string;
    available?: boolean;
};

export const plansApi = {
    async getPlans({ signal }: { signal?: AbortSignal } = {}): Promise<{
        items: Plan[];
    }> {
        const { data } = await instance.get<PlanDto[]>('/api/v1/billing/plans', {
            signal,
        });
        const items = data
            .filter(row => row.available !== false)
            .map(({ id, name, durationDays, amount, currency }) => {
                if (
                    !Number.isSafeInteger(id) ||
                    typeof name !== 'string' ||
                    !name.trim() ||
                    !Number.isSafeInteger(durationDays) ||
                    durationDays <= 0 ||
                    !Number.isFinite(amount) ||
                    amount < 0 ||
                    typeof currency !== 'string' ||
                    !/^[A-Z]{3}$/.test(currency)
                )
                    throw new Error('Invalid billing plan');

                return { id, name, durationDays, price: amount, currency };
            });

        if (new Set(items.map(item => item.id)).size !== items.length)
            throw new Error('Duplicate plan');

        return { items };
    },
};
