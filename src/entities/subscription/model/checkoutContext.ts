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

const previousKey = 'inctagram:payment:v2';

export const checkoutKey = 'inctagram:payment:v3';
export function isOrderId(value: unknown): value is string {
    return (
        typeof value === 'string' &&
        /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value)
    );
}
// A read/write transaction on the same store serializes synchronous claims across tabs.
export function withCheckoutLock(claim: () => boolean): Promise<boolean> {
    if (navigator.locks) return navigator.locks.request(checkoutKey, claim);

    return new Promise((resolve, reject) => {
        const db = indexedDB.open(checkoutKey, 1);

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

export function saveCheckoutContext(value: CheckoutContext | null): boolean {
    try {
        if (value) localStorage.setItem(checkoutKey, JSON.stringify(value));
        else localStorage.removeItem(checkoutKey);
        localStorage.removeItem(previousKey);

        return true;
    } catch {
        return false;
    }
}

export function clearPaymentSession(): void {
    session.abort();
    session = new AbortController();
    removeLegacy();
    saveCheckoutContext(null);
}

export function enterBillingSession(userId: string, previous?: string): boolean {
    removeLegacy();
    if (!previous || previous === userId) return false;
    clearPaymentSession();

    return true;
}

export function readCheckoutContext(
    userId: string,
    discardForeign = false,
): CheckoutContext | null {
    try {
        const raw = localStorage.getItem(checkoutKey);
        const legacy = raw === null;
        const saved = JSON.parse(raw ?? localStorage.getItem(previousKey) ?? 'null');

        if (saved && legacy) {
            // v2 only supported one-time Stripe payments.
            saved.provider = 'stripe';
            saved.autoRenew = false;
        }

        if (!saved) return null;
        if (saved.userId !== userId && !discardForeign) return null;
        if (
            saved.userId === userId &&
            (saved.provider === 'stripe' || saved.provider === 'yookassa') &&
            saved.autoRenew === false &&
            Number.isSafeInteger(saved.planId) &&
            Number.isSafeInteger(saved.paymentMethodId) &&
            typeof saved.requestId === 'string' &&
            /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(
                saved.requestId,
            ) &&
            (saved.orderId === null || isOrderId(saved.orderId))
        ) {
            if (legacy) saveCheckoutContext(saved);

            return saved;
        }
    } catch {
        // Malformed data cannot establish an order.
    }
    saveCheckoutContext(null);

    return null;
}
