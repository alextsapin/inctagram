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

import { paymentQueryKeys, usePaymentAttempts, paymentApi } from '@/entities/payment';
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
    subscriptionQueryKeys,
    useCreateCheckout,
    type CheckoutContext,
    type CheckoutStatus,
    type PaymentMethod,
    type Plan,
} from '@/entities/subscription';

import { observeCheckout } from './billingEvents';
import { consumePaymentReturn, redirectToCheckout } from './paymentReturn';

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
    HttpStatusCode.UnprocessableContent,
]);
const paymentQueryRoots = [
    subscriptionQueryKeys.all,
    planQueryKeys.all,
    paymentMethodQueryKeys.all,
    paymentQueryKeys.all,
];

function usePaymentSession(signedOut: boolean, user?: Me): PaymentSession {
    const client = useQueryClient();
    const router = useRouter();
    const pathname = usePathname();
    const userId = user?.userId;
    const [scope, setScope] = useState<PaymentSessionScope>();
    const ready = Boolean(userId && scope?.userId === userId && !scope.signal.aborted);
    const [checkout, setCheckout] = useState<CheckoutContext | null>(null);
    const [terminal, setTerminal] = useState<CheckoutStatus | null>(null);
    const [notice, setNotice] = useState('');
    const [sync, setSync] = useState<'idle' | 'busy' | 'error' | 'done'>('idle');
    const [returnVersion, setReturnVersion] = useState(0);
    const previousUser = useRef<string | undefined>(undefined);
    const busy = useRef(false);
    const [activity, setActivity] = useState<PaymentSession['activity']>(null);
    const synced = useRef<string | null>(null);
    const { mutateAsync } = useCreateCheckout();
    const id = ready ? checkout?.orderId : null;
    const {
        data: attempts,
        error,
        refetch,
        isPaused,
    } = usePaymentAttempts(Boolean(id && !terminal));
    const order = attempts?.find(row => row.orderId === id);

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
        setCheckout(userId ? readCheckoutContext(userId, true) : null);
        setTerminal(null);
        setNotice('');
        setActivity(null);
        setSync('idle');

        return () => {
            sessionSignal.removeEventListener('abort', abort);
            abort();
        };
    }, [userId, signedOut, client]);

    const reconcile = useCallback(async () => {
        if (
            !id ||
            !userId ||
            terminal ||
            scope?.userId !== userId ||
            scope.signal.aborted
        )
            return;
        await client.cancelQueries({
            queryKey: paymentQueryKeys.attempts(),
            exact: true,
        });
        if (!scope.signal.aborted && readCheckoutContext(scope.userId)?.orderId === id)
            await refetch();
    }, [id, userId, terminal, client, refetch, scope]);

    useEffect(() => {
        if (!id || terminal || !scope) return undefined;

        return observeCheckout(id, reconcile, scope.signal);
    }, [id, terminal, reconcile, scope]);

    useEffect(() => {
        if (!ready) return undefined;
        const restore = (): void => {
            const result = consumePaymentReturn(new URL(window.location.href), id);

            if (result) {
                window.history.replaceState(window.history.state, '', result.href);
                if (!result.matched)
                    setNotice(
                        'This payment return does not match your current checkout.',
                    );
                if (result.cancelled)
                    setNotice(
                        'You left the payment page. Check the current payment status.',
                    );
            }
        };
        const reload = (): void => {
            if (!userId || scope?.signal.aborted) return;
            const saved = readCheckoutContext(userId);

            if (
                saved?.requestId !== checkout?.requestId ||
                saved?.orderId !== checkout?.orderId
            ) {
                setCheckout(saved);
                setTerminal(null);
                synced.current = null;
                setSync('idle');
                setNotice('');
            }
        };
        const storage = (event: StorageEvent): void => {
            if (event.key === checkoutKey) reload();
        };
        const pageshow = (): void => {
            reload();
            restore();
            setReturnVersion(value => value + 1);
            reconcile();
        };

        restore();
        window.addEventListener('pageshow', pageshow);
        window.addEventListener('focus', reconcile);
        window.addEventListener('storage', storage);

        return () => {
            window.removeEventListener('pageshow', pageshow);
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
        if (
            terminal ||
            !id ||
            !userId ||
            scope?.signal.aborted ||
            readCheckoutContext(userId)?.orderId !== id
        )
            return;
        if (order?.status === 'succeeded') {
            setTerminal('PAID');
            synchronize();
        }
    }, [id, order, terminal, synchronize, userId, scope]);

    const begin = async (plan: Plan, method: PaymentMethod): Promise<void> => {
        const signal = scope?.signal;

        if (
            !ready ||
            !userId ||
            !signal ||
            signal.aborted ||
            busy.current ||
            client.getQueryData<Me>(currentUserQueryKey)?.userId !== userId ||
            readCheckoutContext(userId)
        )
            return;

        if (!crypto.randomUUID || !navigator.locks) {
            setNotice('Payment requires a secure browser with Web Locks support.');

            return;
        }
        busy.current = true;
        setActivity('creating');
        setNotice('');
        const attempt: CheckoutContext = {
            userId,
            planId: plan.id,
            paymentMethodId: method.id,
            orderId: null,
            requestId: crypto.randomUUID(),
        };

        try {
            const claimed = await navigator.locks.request(checkoutKey, () => {
                if (
                    signal.aborted ||
                    client.getQueryData<Me>(currentUserQueryKey)?.userId !== userId ||
                    readCheckoutContext(userId)
                )
                    return false;

                return saveCheckoutContext(attempt);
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
            const response = await mutateAsync({
                planId: plan.id,
                provider: method.provider,
                autoRenew: false,
                requestId: attempt.requestId,
                signal,
            });

            if (
                signal.aborted ||
                readCheckoutContext(userId)?.requestId !== attempt.requestId
            )
                return;
            if (
                typeof response?.orderId !== 'string' ||
                !response.orderId.trim() ||
                ['.', '..'].includes(response.orderId)
            )
                return;
            const saved = { ...attempt, orderId: response.orderId };

            if (!saveCheckoutContext(saved)) return;
            setCheckout(saved);
            if (
                typeof response.checkoutUrl !== 'string' ||
                !redirectToCheckout(response.checkoutUrl, method.provider)
            ) {
                setNotice(
                    'The payment page could not be opened. You can still check your payment status.',
                );
            }
        } catch (error) {
            if (signal.aborted) return;

            if (readCheckoutContext(userId)?.requestId !== attempt.requestId) {
                setNotice('Cannot start payment. Check browser storage and try again.');
            } else if (
                isAxiosError(error) &&
                error.response &&
                rejected.has(error.response.status)
            ) {
                saveCheckoutContext(null);

                setCheckout(attempt);
                setTerminal('FAILED');
                setNotice(
                    'Checkout was not created. Review the payment options and try again.',
                );
            }
        } finally {
            if (!signal.aborted) {
                busy.current = false;
                setActivity(null);
            }
        }
    };

    const recover = async (): Promise<void> => {
        const signal = scope?.signal;

        if (!userId || !ready || !signal || signal.aborted || busy.current) return;
        const saved = readCheckoutContext(userId);

        if (!saved || saved.orderId) return;

        busy.current = true;
        setActivity('recovering');
        setNotice('');
        try {
            await client.fetchQuery({
                queryKey: paymentQueryKeys.attempts(),
                queryFn: paymentApi.getAttempts,
                staleTime: 0,
                retry: false,
            });
            if (
                !signal.aborted &&
                readCheckoutContext(userId)?.requestId === saved.requestId
            )
                setNotice(
                    'A previous checkout could not be verified. Check My payments or contact support with the request ID.',
                );
        } catch {
            if (!signal.aborted)
                setNotice('Could not check checkout creation. Try checking again.');
        } finally {
            if (!signal.aborted) {
                busy.current = false;
                setActivity(null);
            }
        }
    };

    const acknowledge = (): void => {
        if (terminal === 'FAILED' && !checkout?.orderId) {
            setCheckout(null);
            setTerminal(null);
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
            (terminal === 'PAID' && sync !== 'done')
        )
            return;
        saveCheckoutContext(null);
        setCheckout(null);
        setTerminal(null);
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
        notice,
        returnVersion,
        status: terminal ?? (id ? 'PENDING' : null),
        error,
        offline: isPaused,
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
