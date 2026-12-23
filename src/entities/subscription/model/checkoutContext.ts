export type CheckoutContext = {
    userId: string;
    planId: number;
    paymentMethodId: number;
    orderId: string | null;
    requestId: string;
};

export const checkoutKey = 'inctagram:payment:v2';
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
        const saved = JSON.parse(localStorage.getItem(checkoutKey) ?? 'null');

        if (!saved) return null;
        if (saved.userId !== userId && !discardForeign) return null;
        if (
            saved.userId === userId &&
            Number.isSafeInteger(saved.planId) &&
            Number.isSafeInteger(saved.paymentMethodId) &&
            typeof saved.requestId === 'string' &&
            /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(
                saved.requestId,
            ) &&
            (saved.orderId === null ||
                (typeof saved.orderId === 'string' &&
                    saved.orderId.trim() &&
                    !['.', '..'].includes(saved.orderId)))
        )
            return saved;
    } catch {
        // Malformed data cannot establish an order.
    }
    saveCheckoutContext(null);

    return null;
}
