// Only use this error when the implementation knows the request could not create a checkout.
export class CheckoutCreationRejected extends Error {}

export type CheckoutRecovery =
    | { kind: 'found'; checkoutId: string }
    | { kind: 'absent' | 'unavailable' };
