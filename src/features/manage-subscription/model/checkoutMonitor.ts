import { HttpStatusCode, isAxiosError } from 'axios';

import {
    checkoutDecision,
    sameSnapshot,
    isTerminal,
    parseCheckout,
    readCheckoutContext,
    subscriptionApi,
    type SnapshotSource,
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
    reportError: (error: Error | null) => void,
    pollMs = DEFAULT_POLL_MS,
): { stop: () => void; read: () => Promise<void> } {
    const { orderId, userId } = attempt;
    const controller = new AbortController();
    const { signal } = controller;
    let latest = initial;
    let paused = false;
    let hasError = false;
    const failed = (error: Error): void => {
        hasError = true;
        reportError(error);
    };
    let disconnect: (() => void) | undefined;
    let request: AbortController | undefined;
    let queued: SubscriptionCheckoutDto | undefined;
    let checking: SubscriptionCheckoutDto | undefined;
    let linkWithdrawn = false;
    let revision = 0;
    let inFlight: Promise<void> | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = (): void => {
        session.removeEventListener('abort', stop);
        clearTimeout(timer);
        request?.abort();
        controller.abort();
    };
    const current = (): boolean => !signal.aborted && !session.aborted && ownsAttempt();

    function ownsAttempt(): boolean {
        const saved = readCheckoutContext(userId);

        return saved?.orderId === orderId && saved.requestId === attempt.requestId;
    }
    const schedule = (): void => {
        if (paused || !current() || latest?.status !== 'reconciliation_required') {
            clearTimeout(timer);
            timer = undefined;
        } else if (!timer && !inFlight) {
            timer = setTimeout(() => {
                timer = undefined;
                read();
            }, pollMs);
        }
    };

    const pause = (error: Error): void => {
        if (!current() || paused) return;
        paused = true;
        queued = undefined;
        disconnect?.();
        request?.abort();
        schedule();
        failed(error);
    };
    const accept = (value: unknown, source: SnapshotSource): boolean => {
        if (!current()) return false;
        const snapshot = parseCheckout(value, attempt);

        if (!snapshot) return false;
        const decision = checkoutDecision(latest, snapshot, source, linkWithdrawn);

        // Deduplicate only within this GET. A later event may repeat a previously
        // rejected change. Keep at most one follow-up, for the newest conflict.
        if (decision === 'verify') {
            if (queued || !sameSnapshot(checking, snapshot)) queued = snapshot;
            if (!inFlight) read();

            return true;
        }
        if (decision === 'ignore') return true;
        queued = undefined;
        hasError = false;
        // A replayed event cannot restore a link after the backend withdrew it.
        if (snapshot.checkoutUrl) linkWithdrawn = false;
        else if (latest?.checkoutUrl) linkWithdrawn = true;
        latest = snapshot;
        revision += 1;
        update(snapshot);
        if (isTerminal(snapshot.status)) stop();
        else schedule();

        return true;
    };
    const listen = (): void => {
        if (orderId && current())
            disconnect = observeCheckout(
                orderId,
                value => accept(value, 'event'),
                read,
                signal,
                pause,
            );
    };

    function read(): Promise<void> {
        if (!orderId || !current()) return Promise.resolve();
        if (inFlight) return inFlight;
        const before = revision;

        checking = queued;
        queued = undefined;
        const active = new AbortController();

        request = active;
        inFlight = subscriptionApi
            .getCheckout(orderId, active.signal)
            .then(snapshot => {
                if (!current() || active.signal.aborted) return;

                if (!isTerminal(snapshot?.status)) {
                    if (checking && before !== revision) return;
                    if (queued) {
                        // An SSE conflict arrived while reading. Only consume it if
                        // this response already confirms the newest candidate.
                        if (!sameSnapshot(queued, parseCheckout(snapshot, attempt)))
                            return;
                        checking = queued;
                        queued = undefined;
                    }
                }
                const source = checking ? 'verification' : 'read';

                if (!accept(snapshot, before === revision ? source : 'late'))
                    throw new Error('Invalid checkout snapshot');
                if (hasError && current() && before === revision) {
                    hasError = false;
                    reportError(null);
                }
                if (paused && current()) {
                    paused = false;
                    listen();
                }
            })
            .catch(error => {
                if (!current() || active.signal.aborted) return;
                if (
                    isAxiosError(error) &&
                    error.response?.status === HttpStatusCode.Unauthorized
                )
                    pause(error);
                else if (before === revision) failed(error);
            })
            .finally(() => {
                inFlight = undefined;
                checking = undefined;
                if (queued && current() && !paused) read();
                else schedule();
            });

        return inFlight;
    }
    if (orderId && current() && !isTerminal(initial?.status)) {
        session.addEventListener('abort', stop, { once: true });
        listen();
        read();
    }

    return { stop, read };
}
