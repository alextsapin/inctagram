'use client';

import {
    createContext,
    useCallback,
    useContext,
    useEffect,
    useRef,
    useState,
    type ReactNode,
} from 'react';

import { useQueryClient } from '@tanstack/react-query';
import { HttpStatusCode, isAxiosError } from 'axios';
import { usePathname, useRouter } from 'next/navigation';

import { paymentQueryKeys } from '@/entities/payment';
import { profileQueryKeys } from '@/entities/profile';
import { currentUserQueryKey, useSession, type Me } from '@/entities/session';
import {
    clearPaymentSession,
    enterBillingSession,
    checkoutKey,
    getCheckoutSessionSignal,
    planQueryKeys,
    paymentMethodQueryKeys,
    readCheckoutContext,
    saveCheckoutContext,
    removeCheckoutContext,
    subscriptionQueryKeys,
    useCreateCheckout,
    type CheckoutContext,
    type SubscriptionCheckoutDto,
    type CheckoutStatus,
    isTerminal,
    parseCheckout,
    isOrderId,
    withCheckoutLock,
    type PaymentMethod,
    type Plan,
} from '@/entities/subscription';

import { monitorCheckout } from './checkoutMonitor';
import { consumePaymentReturn, checkoutLink, providerConfigured } from './paymentReturn';

type PaymentSession = {
    userId?: string;
    ready: boolean;
    checkout: CheckoutContext | null;
    activity: 'creating' | 'recovering' | null;
    begin: (plan: Plan, method: PaymentMethod) => Promise<void>;
    acknowledge: () => void;
    recover: () => Promise<void>;
    notice: string;
    returnVersion: number;
    status: CheckoutStatus | null;
    snapshot: SubscriptionCheckoutDto | null;
    link: string | null;
    error: Error | null;
    offline: boolean;
    sync: 'idle' | 'busy' | 'error' | 'done';
    synchronize: () => Promise<void>;
    reconcile: () => Promise<void>;
};

type PaymentSessionScope = { userId?: string; signal: AbortSignal };

const rejected = new Set<number>([
    HttpStatusCode.BadRequest,
    HttpStatusCode.Unauthorized,
    HttpStatusCode.Forbidden,
    HttpStatusCode.NotFound,
]);
const paymentQueryRoots = [
    subscriptionQueryKeys.all,
    planQueryKeys.all,
    paymentMethodQueryKeys.all,
    paymentQueryKeys.all,
    profileQueryKeys.own(),
];

function usePaymentSession(signedOut: boolean, user?: Me): PaymentSession {
    const client = useQueryClient();
    const router = useRouter();
    const pathname = usePathname();
    const userId = user?.userId;
    const [scope, setScope] = useState<PaymentSessionScope>();
    const ready = Boolean(userId && scope?.userId === userId && !scope.signal.aborted);
    const [checkout, setCheckout] = useState<CheckoutContext | null>(null);
    const [snapshot, setSnapshot] = useState<SubscriptionCheckoutDto | null>(null);
    const [declined, setDeclined] = useState(false);
    const [error, setError] = useState<Error | null>(null);
    const [offline, setOffline] = useState(false);
    const monitor = useRef<ReturnType<typeof monitorCheckout> | null>(null);
    const initial = useRef<SubscriptionCheckoutDto | null>(null);
    const resetStatus = (): void => {
        initial.current = null;
        setSnapshot(null);
        setDeclined(false);
        setError(null);
    };
    const [notice, setNotice] = useState('');
    const [sync, setSync] = useState<'idle' | 'busy' | 'error' | 'done'>('idle');
    const [returnVersion, setReturnVersion] = useState(0);
    const previousUser = useRef<string | undefined>(undefined);
    const busy = useRef(false);
    const [activity, setActivity] = useState<PaymentSession['activity']>(null);
    const synced = useRef<string | null>(null);
    const { mutateAsync } = useCreateCheckout();
    const id = ready ? checkout?.orderId : null;
    const status: CheckoutStatus | null = declined
        ? 'failed'
        : snapshot?.status ?? (id ? 'queued' : null);
    const terminal = isTerminal(status);
    const link =
        ready &&
        snapshot &&
        !terminal &&
        !error &&
        snapshot.status !== 'reconciliation_required'
            ? checkoutLink(snapshot.checkoutUrl, snapshot.provider)
            : null;

    useEffect(() => {
        if (signedOut) {
            clearPaymentSession();
            paymentQueryRoots.forEach(queryKey => client.removeQueries({ queryKey }));
            previousUser.current = undefined;
        }
        if (userId) {
            if (enterBillingSession(userId, previousUser.current)) {
                paymentQueryRoots.forEach(queryKey => {
                    client.resetQueries({ queryKey });
                });
            }
            previousUser.current = userId;
        }

        const controller = new AbortController();
        const sessionSignal = getCheckoutSessionSignal();
        const abort = (): void => controller.abort();

        if (sessionSignal.aborted) abort();
        else sessionSignal.addEventListener('abort', abort, { once: true });

        setScope({ userId, signal: controller.signal });
        busy.current = false;
        synced.current = null;
        setCheckout(userId ? readCheckoutContext(userId) : null);
        resetStatus();
        setNotice('');
        setActivity(null);
        setSync('idle');

        return () => {
            sessionSignal.removeEventListener('abort', abort);
            abort();
        };
    }, [userId, signedOut, client]);

    const reconcile = useCallback(async () => {
        await monitor.current?.read();
    }, []);

    useEffect(() => {
        if (!ready || !checkout?.orderId || terminal || !scope) return undefined;
        const watch = monitorCheckout(
            checkout,
            scope.signal,
            initial.current,
            value => {
                initial.current = value;
                setSnapshot(value);
                setError(null);
            },
            setError,
        );

        monitor.current = watch;

        return () => {
            monitor.current = null;
            watch.stop();
        };
    }, [ready, checkout, scope, terminal]);
    useEffect(() => {
        if (!ready || !userId) return undefined;
        const online = (): void => {
            setOffline(false);
            reconcile();
        };
        const disconnected = (): void => setOffline(true);

        setOffline(!navigator.onLine);
        const reload = (): void => {
            if (!userId || scope?.signal.aborted) return;
            const saved = readCheckoutContext(userId);

            if (
                saved?.requestId !== checkout?.requestId ||
                saved?.orderId !== checkout?.orderId ||
                saved?.conflict !== checkout?.conflict
            ) {
                setCheckout(saved);
                resetStatus();
                synced.current = null;
                setSync('idle');
                setNotice('');
            }
        };
        const storage = (event: StorageEvent): void => {
            if (event.key === checkoutKey(userId)) reload();
        };
        const pageshow = (): void => {
            reload();

            setReturnVersion(value => value + 1);
            reconcile();
        };

        if (consumePaymentReturn(new URL(window.location.href), id)) reconcile();
        window.addEventListener('online', online);
        window.addEventListener('offline', disconnected);
        window.addEventListener('pageshow', pageshow);
        window.addEventListener('focus', reconcile);
        window.addEventListener('storage', storage);

        return () => {
            window.removeEventListener('pageshow', pageshow);
            window.removeEventListener('online', online);
            window.removeEventListener('offline', disconnected);
            window.removeEventListener('focus', reconcile);
            window.removeEventListener('storage', storage);
        };
    }, [ready, pathname, id, reconcile, userId, scope, checkout]);

    const synchronize = useCallback(async () => {
        if (
            !user ||
            !id ||
            scope?.userId !== user.userId ||
            scope.signal.aborted ||
            synced.current === id
        )
            return;
        synced.current = id;
        setSync('busy');
        try {
            await Promise.all(
                [
                    subscriptionQueryKeys.current(),
                    paymentQueryKeys.all,
                    profileQueryKeys.own(),
                    profileQueryKeys.detail(user.username),
                    currentUserQueryKey,
                ].map(queryKey =>
                    client.invalidateQueries({ queryKey }, { throwOnError: true }),
                ),
            );
            if (
                !scope.signal.aborted &&
                readCheckoutContext(scope.userId)?.orderId === id
            ) {
                router.refresh();
                setSync('done');
            }
        } catch {
            if (
                !scope.signal.aborted &&
                readCheckoutContext(scope.userId)?.orderId === id
            ) {
                synced.current = null;
                setSync('error');
            }
        }
    }, [client, id, router, user, scope]);

    useEffect(() => {
        if (status === 'succeeded') synchronize();
    }, [status, synchronize]);

    const submit = async (attempt: CheckoutContext, retry: boolean): Promise<void> => {
        const signal = scope?.signal;

        if (
            !ready ||
            !userId ||
            !signal ||
            signal.aborted ||
            busy.current ||
            attempt.userId !== userId
        )
            return;
        if (!providerConfigured(attempt.provider)) {
            setNotice(
                'Payment provider unavailable. Contact support with the request ID.',
            );

            return;
        }
        busy.current = true;
        setActivity(retry ? 'recovering' : 'creating');
        setNotice('');
        try {
            const claimed = await withCheckoutLock(userId, () => {
                if (
                    signal.aborted ||
                    client.getQueryData<Me>(currentUserQueryKey)?.userId !== userId
                )
                    return false;
                const saved = readCheckoutContext(userId);

                if (retry)
                    return (
                        saved?.requestId === attempt.requestId &&
                        !saved.orderId &&
                        !saved.conflict
                    );

                return !saved && saveCheckoutContext(attempt);
            });

            if (signal.aborted) return;
            if (
                !claimed ||
                readCheckoutContext(userId)?.requestId !== attempt.requestId
            ) {
                setNotice(
                    'Cannot reserve this payment. Check other tabs and browser storage.',
                );

                return;
            }
            setCheckout(attempt);
            const { planId, provider, requestId, autoRenew } = attempt;
            const response = await mutateAsync({
                planId,
                provider,
                requestId,
                autoRenew,
                signal,
            });

            const reserved = readCheckoutContext(userId);

            if (
                signal.aborted ||
                reserved?.requestId !== requestId ||
                reserved.orderId ||
                !isOrderId(response?.orderId)
            )
                return;
            const saved = { ...attempt, orderId: response.orderId };

            if (!saveCheckoutContext(saved)) {
                setNotice(
                    'Unable to save the order. Contact support before trying again.',
                );

                return;
            }
            const value = parseCheckout(response, saved);

            initial.current = value;
            setSnapshot(value);
            setCheckout(saved);
        } catch (reason) {
            if (signal.aborted) return;
            const saved = readCheckoutContext(userId);

            if (saved?.requestId !== attempt.requestId || saved.orderId) {
                setNotice('Could not reserve this payment. Check your browser storage.');

                return;
            }
            const code = isAxiosError(reason) ? reason.response?.status : undefined;

            if (code === HttpStatusCode.Conflict) {
                const blocked = { ...attempt, conflict: true };

                saveCheckoutContext(blocked);
                setCheckout(blocked);
            } else if (!retry && code && rejected.has(code)) {
                removeCheckoutContext(userId);
                setDeclined(true);
                setNotice(
                    'Checkout was not created. Review the payment options and try again.',
                );
            } else if (code === HttpStatusCode.TooManyRequests)
                setNotice('Too many requests. Wait before retrying this payment.');
            else
                setNotice(
                    'Could not verify the order. Retry the same request or contact support.',
                );
        } finally {
            if (!signal.aborted) {
                busy.current = false;
                setActivity(null);
            }
        }
    };

    const begin = async (plan: Plan, method: PaymentMethod): Promise<void> => {
        if (
            !userId ||
            !providerConfigured(method.provider) ||
            busy.current ||
            readCheckoutContext(userId)
        )
            return;
        if (!crypto.randomUUID) {
            setNotice('A secure browser is required for payments.');

            return;
        }
        await submit(
            {
                userId,
                planId: plan.id,
                provider: method.provider,
                paymentMethodId: method.id,
                requestId: crypto.randomUUID(),
                autoRenew: false,
                orderId: null,
            },
            false,
        );
    };
    const recover = async (): Promise<void> => {
        if (!checkout || checkout.conflict || checkout.orderId || declined) return;
        await submit(checkout, true);
    };

    const acknowledge = (): void => {
        if (declined && !checkout?.orderId) {
            setCheckout(null);
            resetStatus();
            setNotice('');

            return;
        }
        if (
            !userId ||
            !id ||
            !terminal ||
            !ready ||
            scope?.signal.aborted ||
            readCheckoutContext(userId)?.orderId !== id ||
            (status === 'succeeded' && sync !== 'done')
        )
            return;
        removeCheckoutContext(userId);
        setCheckout(null);
        resetStatus();
        synced.current = null;
        setSync('idle');
        setNotice('');
    };

    return {
        ready,
        userId,
        checkout: ready ? checkout : null,
        activity: ready ? activity : null,
        begin,
        acknowledge,
        recover,
        notice: ready ? notice : '',
        returnVersion,
        status: ready ? status : null,
        snapshot: ready ? snapshot : null,
        link,
        error: ready ? error : null,
        offline,
        sync,
        synchronize,
        reconcile,
    };
}

const PaymentContext = createContext<ReturnType<typeof usePaymentSession> | null>(null);

export const PaymentProvider = ({
    children,
}: {
    children: ReactNode;
}): React.JSX.Element => {
    const session = useSession();
    const signedOut = session.status === 'guest' || session.status === 'unauthorized';
    const value = usePaymentSession(signedOut, session.user);

    return <PaymentContext.Provider value={value}>{children}</PaymentContext.Provider>;
};

export function useSubscriptionPayment(): ReturnType<typeof usePaymentSession> {
    const value = useContext(PaymentContext);

    if (!value) throw new Error('PaymentProvider is required');

    return value;
}
