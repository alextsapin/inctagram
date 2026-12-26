import { instance } from '@/shared/api';

import type {
    CheckoutResponse,
    CreateCheckoutDto,
    CurrentSubscription,
} from '../model/types';

import type { SubscriptionStateDto, SubscriptionCheckoutDto } from './dto';

const CREATE_TIMEOUT_MS = 30_000;

export const subscriptionApi = {
    async getCurrentSubscription({
        signal,
    }: { signal?: AbortSignal } = {}): Promise<CurrentSubscription> {
        const { data } = await instance.get<SubscriptionStateDto>(
            '/api/v1/billing/subscription',
            { signal },
        );
        const { autoRenew, businessUntil } = data;

        if (
            typeof autoRenew !== 'boolean' ||
            (businessUntil !== null &&
                (typeof businessUntil !== 'string' ||
                    !Number.isFinite(Date.parse(businessUntil))))
        )
            throw new Error('Invalid subscription');

        return { autoRenew, businessUntil };
    },
    async cancelSubscription(signal: AbortSignal): Promise<void> {
        await instance.post('/api/v1/billing/subscription/cancel', undefined, { signal });
    },
    async createCheckout(
        { planId, provider, requestId, autoRenew }: CreateCheckoutDto,
        signal: AbortSignal,
    ): Promise<CheckoutResponse> {
        const { data } = await instance.post<SubscriptionCheckoutDto>(
            '/api/v1/billing/checkout',
            { provider, planId, requestId, autoRenew },
            { signal, timeout: CREATE_TIMEOUT_MS },
        );

        return data;
    },
    async getCheckout(
        orderId: string,
        signal: AbortSignal,
    ): Promise<SubscriptionCheckoutDto> {
        const { data } = await instance.get<SubscriptionCheckoutDto>(
            `/api/v1/billing/checkout/${encodeURIComponent(orderId)}`,
            { signal, timeout: CREATE_TIMEOUT_MS },
        );

        return data;
    },
};
