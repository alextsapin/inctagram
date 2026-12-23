import { instance } from '@/shared/api';

import type {
    CheckoutResponse,
    CreateCheckoutDto,
    CurrentSubscriptionResponse,
    CurrentSubscription,
} from '../model/types';

const CREATE_TIMEOUT_MS = 30_000;
const dateOrNull = (value: unknown): string | null =>
    typeof value === 'string' && Number.isFinite(Date.parse(value)) ? value : null;

// Only explicit server capabilities can enable billing actions.
type AccountDto = {
    userId: string;
    canPurchase?: boolean;
    subscription?: CurrentSubscription | null;
};
export const subscriptionApi = {
    async getCurrentSubscription({
        signal,
    }: { signal?: AbortSignal } = {}): Promise<CurrentSubscriptionResponse> {
        const { data } = await instance.get<AccountDto>('/api/v1/auth/me', { signal });
        const { userId, subscription, canPurchase } = data;

        return {
            userId,
            canPurchase:
                subscription === null && typeof canPurchase === 'boolean'
                    ? canPurchase
                    : null,
            subscription:
                subscription && Number.isSafeInteger(subscription.planId)
                    ? {
                          planId: subscription.planId,
                          endsAt: dateOrNull(subscription.endsAt),
                          nextPaymentAt: dateOrNull(subscription.nextPaymentAt),
                          autoRenew:
                              typeof subscription.autoRenew === 'boolean'
                                  ? subscription.autoRenew
                                  : null,
                      }
                    : null,
        };
    },
    async cancelSubscription(signal: AbortSignal): Promise<void> {
        await instance.delete('/api/v1/billing/auto-renew', { signal });
    },
    async createCheckout(
        { planId, provider, requestId, autoRenew }: CreateCheckoutDto,
        signal: AbortSignal,
    ): Promise<CheckoutResponse> {
        const { data } = await instance.post<CheckoutResponse>(
            '/api/v1/billing/subscriptions',
            { provider, planId, requestId, autoRenew },
            { signal, timeout: CREATE_TIMEOUT_MS },
        );

        return data;
    },
};
