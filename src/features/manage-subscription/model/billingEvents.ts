import type { BillingEvent } from '@/entities/subscription';

type BillingSource = (
    onEvent: (event: BillingEvent) => void,
    onReconnect: () => void,
) => () => void;

// Subscribe first so an event concurrent with the initial GET triggers a fresh read.
export function observeCheckout(
    id: string,
    subscribe: BillingSource,
    reconcile: () => void,
): () => void {
    let listening = true;
    const refresh = (): void => {
        if (listening) reconcile();
    };
    const unsubscribe = subscribe(event => {
        if (
            event?.type === 'payment.status.changed' &&
            event.checkoutId === id &&
            (event.status === 'PENDING' ||
                event.status === 'PAID' ||
                event.status === 'FAILED')
        )
            refresh();
    }, refresh);

    refresh();

    return () => {
        listening = false;
        unsubscribe();
    };
}
