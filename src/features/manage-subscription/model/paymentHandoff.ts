export const PAYMENT_CONFIRMATION_HINT_MS = 30_000;
export const paymentHandoffPrefix = 'inctagram:payment:handoff:v1:';

const requestIdPattern =
    /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const orderIdPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

export const paymentHandoffKey = (userId: string): string =>
    `${paymentHandoffPrefix}${userId}`;

type PaymentHandoff = { orderId: string; requestId: string };

function parseHandoff(value: unknown): PaymentHandoff | null {
    if (!value || typeof value !== 'object') return null;
    const { orderId, requestId } = value as Partial<PaymentHandoff>;

    if (
        typeof orderId !== 'string' ||
        !orderIdPattern.test(orderId) ||
        typeof requestId !== 'string' ||
        !requestIdPattern.test(requestId)
    )
        return null;

    return { orderId, requestId };
}

export function markPaymentHandoff(
    userId: string,
    orderId: string,
    requestId: string,
): boolean {
    const handoff = parseHandoff({ orderId, requestId });

    if (!userId || !handoff) return false;
    try {
        localStorage.setItem(paymentHandoffKey(userId), JSON.stringify(handoff));

        return true;
    } catch {
        return false;
    }
}

export function hasPaymentHandoff(
    userId: string,
    orderId: string | null,
    requestId: string,
): boolean {
    if (!userId || !orderId) return false;
    try {
        const raw = localStorage.getItem(paymentHandoffKey(userId));

        if (!raw) return false;
        const handoff = parseHandoff(JSON.parse(raw));

        return handoff?.orderId === orderId && handoff.requestId === requestId;
    } catch {
        return false;
    }
}

export function clearPaymentHandoff(userId: string): boolean {
    if (!userId) return false;
    try {
        localStorage.removeItem(paymentHandoffKey(userId));

        return true;
    } catch {
        return false;
    }
}

export function clearPaymentHandoffs(): void {
    try {
        const keys: string[] = [];

        for (let index = localStorage.length - 1; index >= 0; index -= 1) {
            const key = localStorage.key(index);

            if (key?.startsWith(paymentHandoffPrefix)) keys.push(key);
        }
        keys.forEach(key => localStorage.removeItem(key));
    } catch {
        // Storage can be disabled.
    }
}
