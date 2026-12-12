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
    enterBillingSession,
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
    creating: boolean;
    begin: (plan: Plan, method: PaymentMethod) => Promise<void>;
    finish: () => void;
    notice: string;
    returnVersion: number;
    status: CheckoutStatus | null;
    error: Error | null;
    offline: boolean;
    sync: 'idle' | 'busy' | 'error' | 'done';
    synchronize: () => Promise<void>;
    reconcile: () => Promise<void>;
};

function usePaymentSession(user?: Me): PaymentSession {
    const client = useQueryClient();
    const router = useRouter();
    const pathname = usePathname();
    const userId = user?.userId;
    const [owner, setOwner] = useState<string>();
    const ready = Boolean(userId && owner === userId);
    const [checkout, setCheckout] = useState<CheckoutContext | null>(null);
    const [terminal, setTerminal] = useState<CheckoutStatus | null>(null);
    const [notice, setNotice] = useState('');
    const [sync, setSync] = useState<'idle' | 'busy' | 'error' | 'done'>('idle');
    const [returnVersion, setReturnVersion] = useState(0);
    const active = useRef<string | undefined>(undefined);
    const lock = useRef(false);
    const synced = useRef<string | null>(null);
    const { mutateAsync, isPending: creating } = useCreateCheckout();
    const id = ready ? checkout?.checkoutId : null;
    const { data, error, refetch, isPaused } = useCheckoutStatus(
        id && !terminal ? id : null,
    );

    useEffect(() => {
        active.current = userId;
        lock.current = false;
        synced.current = null;
        setOwner(userId);
        setCheckout(null);
        setTerminal(null);
        setNotice('');
        setSync('idle');
        if (userId) {
            if (enterBillingSession(userId)) {
                [
                    subscriptionQueryKeys.all,
                    planQueryKeys.all,
                    paymentMethodQueryKeys.all,
                    paymentQueryKeys.all,
                ].forEach(queryKey => {
                    client.resetQueries({ queryKey });
                });
            }
            const saved = readCheckoutContext(userId);

            setCheckout(saved);
            if (saved && !saved.checkoutId)
                setNotice(
                    'Checkout creation could not be confirmed. Check your subscription before trying again.',
                );
        }

        return () => {
            active.current = undefined;
        };
    }, [userId, client]);

    const reconcile = useCallback(async () => {
        if (!id || !user || terminal) return;
        await client.cancelQueries({
            queryKey: subscriptionQueryKeys.checkout(id),
            exact: true,
        });
        if (
            active.current === user.userId &&
            readCheckoutContext(user.userId)?.checkoutId === id
        )
            await refetch();
    }, [id, user, terminal, client, refetch]);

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
        if (!user || !id || synced.current === id) return;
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
                active.current === user.userId &&
                readCheckoutContext(user.userId)?.checkoutId === id
            ) {
                router.refresh();
                setSync('done');
            }
        } catch {
            if (
                active.current === user.userId &&
                readCheckoutContext(user.userId)?.checkoutId === id
            ) {
                synced.current = null;
                setSync('error');
            }
        }
    }, [client, id, router, user]);

    useEffect(() => {
        if (terminal || !id || (data?.status !== 'PAID' && data?.status !== 'FAILED'))
            return;
        setTerminal(data.status);
        if (data.status === 'PAID') synchronize();
    }, [id, data, terminal, synchronize]);

    const begin = async (plan: Plan, method: PaymentMethod): Promise<void> => {
        if (
            !ready ||
            !user ||
            active.current !== user.userId ||
            lock.current ||
            readCheckoutContext(user.userId)
        )
            return;
        if (client.getQueryData<Me>(currentUserQueryKey)?.userId !== user.userId) return;
        lock.current = true;
        const attempt: CheckoutContext = {
            userId: user.userId,
            planId: plan.id,
            paymentMethodId: method.id,
            checkoutId: null,
        };

        saveCheckoutContext(attempt);
        setCheckout(attempt);
        setNotice('');
        try {
            const response = await mutateAsync({
                planId: plan.id,
                paymentMethodId: method.id,
            });

            if (
                active.current !== user.userId ||
                readCheckoutContext(user.userId) !== attempt
            )
                return;
            if (!response.checkoutId) throw new Error('Missing checkout ID');
            const saved = { ...attempt, checkoutId: response.checkoutId };

            saveCheckoutContext(saved);
            setCheckout(saved);
            if (
                !isMockCheckoutUrl(response.checkoutUrl) &&
                !redirectToCheckout(response.checkoutUrl, method.provider)
            ) {
                setNotice(
                    'The payment page could not be opened. You can still check your payment status.',
                );
            }
        } catch {
            if (
                active.current === user.userId &&
                readCheckoutContext(user.userId) === attempt
            )
                setNotice(
                    'Could not confirm checkout creation. Check your subscription before trying again.',
                );
        } finally {
            lock.current = false;
        }
    };

    const finish = (): void => {
        if (creating || (id && !terminal) || (terminal === 'PAID' && sync !== 'done'))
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
        creating,
        begin,
        finish,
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
    const value = usePaymentSession(session.user);

    useEffect(() => {
        if (session.status === 'guest' || session.status === 'unauthorized')
            saveCheckoutContext(null);
    }, [session.status]);

    return <PaymentContext.Provider value={value}>{children}</PaymentContext.Provider>;
};

export function useSubscriptionPayment(): ReturnType<typeof usePaymentSession> {
    const value = useContext(PaymentContext);

    if (!value) throw new Error('PaymentProvider is required');

    return value;
}
