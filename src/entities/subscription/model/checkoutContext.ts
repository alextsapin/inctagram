import type { PaymentProviderType } from '../api/dto';

export type CheckoutContext = {
    userId: string;
    planId: number;
    provider: PaymentProviderType;
    autoRenew: boolean;
    confirmedPrice?: number;
    conflict?: boolean;
    paymentMethodId: number;
    orderId: string | null;
    requestId: string;
};

const legacyKeys = ['inctagram:payment:v3', 'inctagram:payment:v2'];

export const checkoutKey = (userId: string): string => `inctagram:payment:v4:${userId}`;
export function isOrderId(value: unknown): value is string {
    return (
        typeof value === 'string' &&
        /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value)
    );
}
let session = new AbortController();

export const getCheckoutSessionSignal = (): AbortSignal => session.signal;

function removeLegacy(): void {
    try {
        sessionStorage.removeItem('inctagram:payment:checkout');
        Object.keys(sessionStorage)
            .filter(key => key.startsWith('inctagram:billing:'))
            .forEach(key => sessionStorage.removeItem(key));
    } catch {
        // Storage can be disabled.
    }
}

export function clearPaymentSession(): void {
    session.abort();
    session = new AbortController();
    removeLegacy();
}

export function enterBillingSession(userId: string, previous?: string): boolean {
    removeLegacy();
    if (!previous || previous === userId) return false;
    clearPaymentSession();

    return true;
}

function positiveId(value: unknown): value is number {
    return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

// Reconstruct the allowlisted fields only, including during legacy migration.
function parseAttempt(userId: string, value: unknown): CheckoutContext | null {
    if (!userId || !value || typeof value !== 'object') return null;
    const row: Partial<CheckoutContext> = value;
    const {
        planId,
        provider,
        requestId,
        orderId,
        autoRenew,
        paymentMethodId,
        conflict,
        confirmedPrice,
    } = row;

    if (
        (row.userId !== undefined && row.userId !== userId) ||
        !positiveId(planId) ||
        !positiveId(paymentMethodId) ||
        (provider !== 'stripe' && provider !== 'yookassa') ||
        typeof autoRenew !== 'boolean' ||
        (confirmedPrice !== undefined &&
            (typeof confirmedPrice !== 'number' ||
                !Number.isFinite(confirmedPrice) ||
                confirmedPrice < 0)) ||
        (conflict !== undefined && typeof conflict !== 'boolean') ||
        (conflict && orderId !== null) ||
        (orderId !== null && !isOrderId(orderId)) ||
        typeof requestId !== 'string' ||
        !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(
            requestId,
        )
    )
        return null;

    return {
        userId,
        planId,
        provider,
        requestId,
        orderId,
        autoRenew,
        paymentMethodId,
        ...(confirmedPrice !== undefined ? { confirmedPrice } : {}),
        ...(conflict ? { conflict: true } : {}),
    };
}

export function saveCheckoutContext(value: CheckoutContext): boolean {
    const attempt = parseAttempt(value.userId, value);

    if (!attempt) return false;
    const { userId, ...fields } = attempt;

    try {
        localStorage.setItem(checkoutKey(userId), JSON.stringify(fields));

        return true;
    } catch {
        return false;
    }
}

export function removeCheckoutContext(userId: string): boolean {
    try {
        localStorage.removeItem(checkoutKey(userId));

        return true;
    } catch {
        return false;
    }
}

function storedValue(key: string): unknown {
    const raw = localStorage.getItem(key);

    if (!raw) return null;
    try {
        return JSON.parse(raw);
    } catch {
        return null;
    }
}

export function hasLegacyCheckout(): boolean {
    try {
        return legacyKeys.some(key => !!localStorage.getItem(key));
    } catch {
        return false;
    }
}

// Reads from SSE and storage events must never delete or overwrite a newer
// attempt. Only the lock holder may persist a legacy context.
export function readCheckoutContext(
    userId: string,
    migrate = false,
): CheckoutContext | null {
    try {
        const key = checkoutKey(userId);
        const value = storedValue(key);
        let attempt = parseAttempt(userId, value);

        if (attempt && !migrate) return attempt;
        legacyKeys.forEach(legacyKey => {
            const legacy = storedValue(legacyKey);

            if (
                !legacy ||
                typeof legacy !== 'object' ||
                !('userId' in legacy) ||
                legacy.userId !== userId
            )
                return;
            const candidate = parseAttempt(
                userId,
                legacyKey === 'inctagram:payment:v2'
                    ? { ...legacy, provider: 'stripe', autoRenew: false }
                    : legacy,
            );

            if (!attempt && candidate) {
                attempt = candidate;
                if (migrate && !saveCheckoutContext(candidate)) return;
            }
            if (migrate) localStorage.removeItem(legacyKey);
        });

        return attempt;
    } catch {
        return null;
    }
}
