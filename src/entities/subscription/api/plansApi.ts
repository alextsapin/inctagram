import { instance } from '@/shared/api';

import type { Plan } from '../model/types';

import type { PlanResponseDto } from './dto';

const MAX_PLAN_ID = 2147483647;

export const plansApi = {
    async getPlans({ signal }: { signal?: AbortSignal } = {}): Promise<{
        items: Plan[];
    }> {
        const { data } = await instance.get<PlanResponseDto[]>('/api/v1/billing/plans', {
            signal,
        });
        const items = data
            .filter(row => row.type === 'business')
            .map(({ id, name, expTime, price }) => {
                if (
                    !Number.isSafeInteger(id) ||
                    id < 1 ||
                    id > MAX_PLAN_ID ||
                    typeof name !== 'string' ||
                    !name.trim() ||
                    !['PT5M', 'P1M', 'P3M', 'P1Y'].includes(expTime) ||
                    !Number.isFinite(price) ||
                    price < 0
                )
                    throw new Error('Invalid billing plan');

                return { id, name, expTime, price };
            });

        if (new Set(items.map(item => item.id)).size !== items.length)
            throw new Error('Duplicate plan');

        return { items };
    },
};
