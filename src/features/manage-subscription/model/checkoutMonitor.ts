import { HttpStatusCode, isAxiosError } from 'axios';

import {
    checkoutDecision,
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
    let verify = false;
    let linkWithdrawn = false;
    let verifiedRevision: number | undefined;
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
        verify = false;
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

        // Coalesce conflicting frames per revision. Only a fresh GET can start a new verification.
        if (decision === 'verify') {
            if (source === 'read' || verifiedRevision !== revision) {
                verifiedRevision = revision;
                verify = true;
                if (!inFlight) read();
            }

            return true;
        }
        if (decision === 'ignore') return true;
        verify = false;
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
        const verification = verify;

        verify = false;
        const active = new AbortController();

        request = active;
        inFlight = subscriptionApi
            .getCheckout(orderId, active.signal)
            .then(snapshot => {
                if (!current() || active.signal.aborted) return;
                const source = verification ? 'verification' : 'read';

                if (verification && before !== revision && !isTerminal(snapshot?.status))
                    return;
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
                if (verify && current() && !paused) read();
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
