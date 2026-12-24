import type { PaymentProviderType } from '../api/dto';

export type CheckoutContext = {
    userId: string;
    planId: number;
    provider: PaymentProviderType;
    autoRenew: false;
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
// A read/write transaction on the same store serializes synchronous claims across tabs.
export function withCheckoutLock(userId: string, claim: () => boolean): Promise<boolean> {
    if (navigator.locks) return navigator.locks.request(checkoutKey(userId), claim);

    return new Promise((resolve, reject) => {
        const db = indexedDB.open('inctagram:payment:v4', 1);

        db.onupgradeneeded = () => db.result.createObjectStore('claims');
        db.onerror = () => reject(db.error);
        db.onsuccess = () => {
            const connection = db.result;
            const tx = connection.transaction('claims', 'readwrite');
            let result = false;

            tx.objectStore('claims').get('checkout').onsuccess = () => {
                result = claim();
            };
            tx.oncomplete = () => {
                connection.close();
                resolve(result);
            };
            tx.onabort = () => {
                connection.close();
                reject(tx.error);
            };
        };
    });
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
    const { planId, provider, requestId, orderId, autoRenew, paymentMethodId, conflict } =
        row;

    if (
        (row.userId !== undefined && row.userId !== userId) ||
        !positiveId(planId) ||
        !positiveId(paymentMethodId) ||
        (provider !== 'stripe' && provider !== 'yookassa') ||
        autoRenew !== false ||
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
        localStorage.removeItem(key);

        return null;
    }
}

export function readCheckoutContext(userId: string): CheckoutContext | null {
    try {
        const key = checkoutKey(userId);
        const value = storedValue(key);
        let attempt = parseAttempt(userId, value);

        if (value && !attempt) removeCheckoutContext(userId);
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
                if (!saveCheckoutContext(candidate)) return;
            }
            localStorage.removeItem(legacyKey);
        });

        return attempt;
    } catch {
        return null;
    }
}
