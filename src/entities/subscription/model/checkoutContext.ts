// Only checkout references belong here. Payment status always comes from Billing API.
export type CheckoutContext = {
    userId: string;
    planId: string;
    paymentMethodId: string;
    checkoutId: string | null;
};

const key = 'inctagram:payment:checkout';
let context: CheckoutContext | null | undefined;

export function saveCheckoutContext(value: CheckoutContext | null): void {
    context = value;
    try {
        if (value) sessionStorage.setItem(key, JSON.stringify(value));
        else sessionStorage.removeItem(key);
    } catch {
        // The tab can continue the mock flow in memory.
    }
}

export function readCheckoutContext(userId: string): CheckoutContext | null {
    if (context === undefined) {
        try {
            const saved = JSON.parse(sessionStorage.getItem(key) ?? 'null');

            if (
                saved &&
                typeof saved.planId === 'string' &&
                saved.planId &&
                typeof saved.paymentMethodId === 'string' &&
                saved.paymentMethodId &&
                (saved.checkoutId === null ||
                    (typeof saved.checkoutId === 'string' && saved.checkoutId)) &&
                saved.userId === userId
            ) {
                context = saved;
            } else {
                saveCheckoutContext(null);
            }
        } catch {
            saveCheckoutContext(null);
        }
    }
    if (context && context.userId !== userId) saveCheckoutContext(null);

    return context ?? null;
}
