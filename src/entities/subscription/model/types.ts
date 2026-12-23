import type {
    PaymentProviderType,
    PlanResponseDto,
    StartSubscriptionDto,
    SubscriptionCheckoutDto,
} from '../api/dto';

export type Plan = Pick<PlanResponseDto, 'id' | 'name' | 'price' | 'expTime'>;
export type PaymentMethod = { id: number; provider: PaymentProviderType; name: string };
export type CurrentSubscription = { autoRenew: boolean; businessUntil: string | null };
export type CreateCheckoutDto = Pick<StartSubscriptionDto, 'requestId' | 'planId'> & {
    provider: PaymentProviderType;
    autoRenew: false;
};
export type CheckoutResponse = SubscriptionCheckoutDto;
