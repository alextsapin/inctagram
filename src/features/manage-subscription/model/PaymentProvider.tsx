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
import { usePathname, useRouter } from 'next/navigation';

import { paymentQueryKeys } from '@/entities/payment';
import { profileQueryKeys } from '@/entities/profile';
import { currentUserQueryKey, useSession, type Me } from '@/entities/session';
import {
    CheckoutCreationRejected,
    clearPaymentSession,
    createMockCheckoutAttemptId,
    enterBillingSession,
    getCheckoutSessionSignal,
    subscriptionApi,
    planQueryKeys,
    paymentMethodQueryKeys,
    isMockCheckoutUrl,
    readCheckoutContext,
    saveCheckoutContext,
    subscribeToMockBillingEvents,
    subscriptionQueryKeys,
    useCheckoutStatus,
    useCreateCheckout,
    type CheckoutContext,
    type CheckoutStatus,
    type PaymentMethod,
    type Plan,
} from '@/entities/subscription';

import { observeCheckout } from './billingEvents';
import { consumePaymentReturn, redirectToCheckout } from './paymentReturn';

type PaymentSession = {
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
    const id = ready ? checkout?.checkoutId : null;
    const { data, error, refetch, isPaused } = useCheckoutStatus(
        id && !terminal ? id : null,
    );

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
            queryKey: subscriptionQueryKeys.checkout(id),
            exact: true,
        });
        if (!scope.signal.aborted && readCheckoutContext(scope.userId)?.checkoutId === id)
            await refetch();
    }, [id, userId, terminal, client, refetch, scope]);

    useEffect(() => {
        if (!id || terminal) return undefined;

        return observeCheckout(id, subscribeToMockBillingEvents, reconcile);
    }, [id, terminal, reconcile]);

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
        const pageshow = (): void => {
            restore();
            setReturnVersion(value => value + 1);
            reconcile();
        };

        restore();
        window.addEventListener('pageshow', pageshow);

        return () => window.removeEventListener('pageshow', pageshow);
    }, [ready, pathname, id, reconcile]);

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
                readCheckoutContext(scope.userId)?.checkoutId === id
            ) {
                router.refresh();
                setSync('done');
            }
        } catch {
            if (
                !scope.signal.aborted &&
                readCheckoutContext(scope.userId)?.checkoutId === id
            ) {
                synced.current = null;
                setSync('error');
            }
        }
    }, [client, id, router, user, scope]);

    useEffect(() => {
        if (terminal || !id || (data?.status !== 'PAID' && data?.status !== 'FAILED'))
            return;
        setTerminal(data.status);
        if (data.status === 'PAID') synchronize();
    }, [id, data, terminal, synchronize]);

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

        busy.current = true;
        const attempt: CheckoutContext = {
            userId,
            planId: plan.id,
            paymentMethodId: method.id,
            checkoutId: null,
            attemptId: createMockCheckoutAttemptId(),
        };

        saveCheckoutContext(attempt);
        setCheckout(attempt);
        setActivity('creating');
        setNotice('');
        try {
            const response = await mutateAsync({
                planId: plan.id,
                paymentMethodId: method.id,
                attemptId: attempt.attemptId,
                signal,
            });

            if (signal.aborted || readCheckoutContext(userId) !== attempt) return;
            if (typeof response?.checkoutId !== 'string' || !response.checkoutId.trim())
                return;

            const saved = { ...attempt, checkoutId: response.checkoutId };

            saveCheckoutContext(saved);
            setCheckout(saved);
            if (
                typeof response.checkoutUrl !== 'string' ||
                (!isMockCheckoutUrl(response.checkoutUrl) &&
                    !redirectToCheckout(response.checkoutUrl, method.provider))
            ) {
                setNotice(
                    'The payment page could not be opened. You can still check your payment status.',
                );
            }
        } catch (error) {
            if (
                !signal.aborted &&
                readCheckoutContext(userId) === attempt &&
                error instanceof CheckoutCreationRejected
            ) {
                saveCheckoutContext(null);
                setCheckout(null);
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

        if (!saved || saved.checkoutId) return;

        busy.current = true;
        setActivity('recovering');
        setNotice('');
        // Refresh account data as useful context. Only the checkout lookup can unlock a new attempt.
        [subscriptionQueryKeys.current(), currentUserQueryKey].forEach(queryKey => {
            client.invalidateQueries({ queryKey });
        });
        try {
            const result = await subscriptionApi.recoverCheckout(saved.attemptId, signal);

            if (signal.aborted || readCheckoutContext(userId) !== saved) return;
            if (result.kind === 'found') {
                const restored = { ...saved, checkoutId: result.checkoutId };

                saveCheckoutContext(restored);
                setCheckout(restored);
            } else if (result.kind === 'absent') {
                saveCheckoutContext(null);
                setCheckout(null);
                setNotice(
                    'No checkout was created. You can review the payment options again.',
                );
            } else {
                setNotice(
                    'A previous checkout could not be verified. New payments are still blocked.',
                );
            }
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
        if (
            !userId ||
            !id ||
            !terminal ||
            !ready ||
            scope?.signal.aborted ||
            readCheckoutContext(userId)?.checkoutId !== id ||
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
        checkout: ready ? checkout : null,
        activity: ready ? activity : null,
        begin,
        acknowledge,
        recover,
        notice,
        returnVersion,
        status: id ? terminal ?? 'PENDING' : null,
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
