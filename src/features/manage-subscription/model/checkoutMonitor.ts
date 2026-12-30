import { HttpStatusCode, isAxiosError } from 'axios';

import {
    checkoutDecision,
    sameSnapshot,
    isTerminal,
    parseCheckout,
    readCheckoutContext,
    subscriptionApi,
    type CheckoutStatus,
    type SnapshotSource,
    type CheckoutContext,
    type SubscriptionCheckoutDto,
} from '@/entities/subscription';

import { observeCheckout } from './billingEvents';
import { checkoutTermsDiffer } from './checkoutTerms';

const DEFAULT_POLL_MS = 15000;

export type TermsVerification = 'idle' | 'checking' | 'failed';

export type CheckoutReadResult =
    | { outcome: 'ok' | 'error'; status: CheckoutStatus }
    | { outcome: 'aborted' | 'missing' | 'stale' | 'ended' };

export function monitorCheckout(
    attempt: CheckoutContext,
    session: AbortSignal,
    initial: SubscriptionCheckoutDto | null,
    update: (snapshot: SubscriptionCheckoutDto) => void,
    reportError: (error: Error | null) => void,
    onVerification?: (state: TermsVerification) => void,
    pollMs = DEFAULT_POLL_MS,
): {
    stop: () => void;
    read: () => Promise<CheckoutReadResult>;
    canUse: (snapshot: SubscriptionCheckoutDto) => boolean;
} {
    const { orderId, userId } = attempt;
    const controller = new AbortController();
    const { signal } = controller;
    let latest = initial;
    let verification: TermsVerification = 'idle';
    const verify = (state: TermsVerification): void => {
        if (verification === state) return;
        verification = state;
        onVerification?.(state);
    };
    let paused = false;
    let hasError = false;
    const failed = (error: Error): void => {
        hasError = true;
        if (verification !== 'idle') verify('failed');
        reportError(error);
    };
    let disconnect: (() => void) | undefined;
    let request: AbortController | undefined;
    let queued: SubscriptionCheckoutDto | undefined;
    let checking: SubscriptionCheckoutDto | undefined;
    let linkWithdrawn = false;
    let revision = 0;
    let inFlight: Promise<CheckoutReadResult> | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = (): void => {
        session.removeEventListener('abort', stop);
        queued = undefined;
        checking = undefined;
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
        if (!current()) return;
        if (paused) {
            failed(error);

            return;
        }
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

        const terminal = isTerminal(snapshot.status);

        // Only a valid GET or a terminal result can resolve a conflict.
        // Keep at most one follow-up for the newest candidate.
        if (
            decision === 'verify' ||
            (verification !== 'idle' &&
                source === 'event' &&
                !terminal &&
                decision === 'accept') ||
            (!latest &&
                source === 'event' &&
                !terminal &&
                checkoutTermsDiffer(attempt, snapshot))
        ) {
            if (!queued && sameSnapshot(checking, snapshot)) return true;
            verify('checking');
            queued = snapshot;
            if (!inFlight) read();

            return true;
        }
        if (source === 'verification' || terminal) {
            // A stale queued response cannot validate a pending order.
            if (decision === 'ignore' && !sameSnapshot(snapshot, latest)) return false;
            verify('idle');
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
        if (terminal) stop();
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

    function read(): Promise<CheckoutReadResult> {
        if (!orderId) return Promise.resolve({ outcome: 'missing' });
        if (session.aborted) return Promise.resolve({ outcome: 'ended' });
        if (!current())
            return Promise.resolve({ outcome: signal.aborted ? 'aborted' : 'stale' });
        if (inFlight) return inFlight;
        const before = revision;

        if (verification === 'failed') verify('checking');
        checking = queued;
        queued = undefined;
        const active = new AbortController();

        request = active;
        inFlight = subscriptionApi
            .getCheckout(orderId, active.signal)
            .then((snapshot): CheckoutReadResult => {
                if (session.aborted) return { outcome: 'ended' };
                if (active.signal.aborted || signal.aborted)
                    return { outcome: 'aborted' };
                if (!ownsAttempt()) return { outcome: 'stale' };

                if (!isTerminal(snapshot?.status)) {
                    if (checking && before !== revision) return { outcome: 'stale' };
                    if (queued) {
                        // An SSE conflict arrived while reading. Only consume it if
                        // this response already confirms the newest candidate.
                        if (
                            before !== revision ||
                            !sameSnapshot(queued, parseCheckout(snapshot, attempt))
                        )
                            return { outcome: 'stale' };
                        checking = queued;
                        queued = undefined;
                    }
                }
                const source = verification === 'checking' ? 'verification' : 'read';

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

                if (!latest || !sameSnapshot(snapshot, latest))
                    return { outcome: 'stale' };

                return { outcome: 'ok', status: latest.status };
            })
            .catch((error): CheckoutReadResult => {
                if (session.aborted) return { outcome: 'ended' };
                if (active.signal.aborted || signal.aborted)
                    return { outcome: 'aborted' };
                if (!ownsAttempt()) return { outcome: 'stale' };
                if (
                    isAxiosError(error) &&
                    error.response?.status === HttpStatusCode.Unauthorized
                )
                    pause(error);
                else if (!queued && before === revision) failed(error);

                if (before !== revision || queued) return { outcome: 'stale' };

                return { outcome: 'error', status: latest?.status ?? 'queued' };
            })
            .then((result): CheckoutReadResult | Promise<CheckoutReadResult> => {
                inFlight = undefined;
                checking = undefined;
                // The existing follow-up GET resolves conflicting terms before the UI reports a result.
                if (queued && current() && !paused) return read();
                schedule();

                return result;
            });

        return inFlight;
    }
    if (orderId && current() && !isTerminal(initial?.status)) {
        session.addEventListener('abort', stop, { once: true });
        if (initial && checkoutTermsDiffer(attempt, initial)) {
            queued = initial;
            verify('checking');
        }
        listen();
        read();
    }

    // Click handlers from the previous React render must check the live monitor.
    const canUse = (snapshot: SubscriptionCheckoutDto): boolean =>
        current() && !hasError && verification === 'idle' && latest === snapshot;

    return { stop, read, canUse };
}
