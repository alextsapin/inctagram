import type {
    PaymentProviderType,
    PlanResponseDto,
    SubscriptionCheckoutDto,
} from '../api/dto';

export type Plan = Pick<PlanResponseDto, 'id' | 'name' | 'price' | 'expTime'>;
export type PaymentMethod = { id: number; provider: PaymentProviderType; name: string };
export type CurrentSubscription = { autoRenew: boolean; businessUntil: string | null };
export type CreateCheckoutDto = {
    requestId: string;
    planId: number;
    provider: PaymentProviderType;
    autoRenew: boolean;
};
export type CheckoutResponse = SubscriptionCheckoutDto;
