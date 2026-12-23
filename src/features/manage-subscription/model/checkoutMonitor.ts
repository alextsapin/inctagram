import {
    isTerminal,
    parseCheckout,
    readCheckoutContext,
    subscriptionApi,
    type CheckoutContext,
    type SubscriptionCheckoutDto,
} from '@/entities/subscription';

import { observeCheckout } from './billingEvents';

const DEFAULT_POLL_MS = 15000;

export function monitorCheckout(
    attempt: CheckoutContext,
    session: AbortSignal,
    initial: SubscriptionCheckoutDto | null,
    update: (snapshot: SubscriptionCheckoutDto) => void,
    failed: (error: Error) => void,
    pollMs = DEFAULT_POLL_MS,
): { stop: () => void; read: () => Promise<void> } {
    const { orderId, userId } = attempt;
    const controller = new AbortController();
    const { signal } = controller;
    let latest = initial;
    let revision = 0;
    let inFlight: Promise<void> | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = (): void => {
        session.removeEventListener('abort', stop);
        clearTimeout(timer);
        controller.abort();
    };
    const current = (): boolean =>
        !signal.aborted &&
        !session.aborted &&
        readCheckoutContext(userId)?.orderId === orderId;
    const schedule = (): void => {
        if (!current() || latest?.status !== 'reconciliation_required') {
            clearTimeout(timer);
            timer = undefined;
        } else if (!timer && !inFlight) {
            timer = setTimeout(() => {
                timer = undefined;
                read();
            }, pollMs);
        }
    };
    const accept = (value: unknown): boolean => {
        if (!current()) return false;
        const snapshot = parseCheckout(value, attempt);

        if (!snapshot) return false;
        latest = snapshot;
        revision += 1;
        update(snapshot);
        if (isTerminal(snapshot.status)) stop();
        else schedule();

        return true;
    };

    function read(): Promise<void> {
        if (!orderId || !current()) return Promise.resolve();
        if (inFlight) return inFlight;
        const before = revision;

        inFlight = subscriptionApi
            .getCheckout(orderId, signal)
            .then(snapshot => {
                if (!current()) return;
                // A frame arriving during this GET takes priority over an older intermediate state.
                if (before !== revision && !isTerminal(snapshot?.status)) return;
                if (!accept(snapshot)) throw new Error('Invalid checkout snapshot');
            })
            .catch(error => {
                if (current() && before === revision) failed(error);
            })
            .finally(() => {
                inFlight = undefined;
                schedule();
            });

        return inFlight;
    }
    if (orderId && current() && !isTerminal(initial?.status)) {
        session.addEventListener('abort', stop, { once: true });
        observeCheckout(orderId, accept, read, signal);
        read();
    }

    return { stop, read };
}
