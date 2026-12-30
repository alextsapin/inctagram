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
    hasLegacyCheckout,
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
import { accountSettingsHref, paymentCancelReturnHref } from '@/shared/config/navigation';

import {
    monitorCheckout,
    type CheckoutReadResult,
    type TermsVerification,
} from './checkoutMonitor';
import {
    canAutoOpenCheckout,
    checkoutTermsDiffer,
    checkoutTermsKey,
} from './checkoutTerms';
import {
    clearPaymentHandoff,
    clearPaymentHandoffs,
    hasPaymentHandoff,
    markPaymentHandoff,
} from './paymentHandoff';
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
    unsafeUrl: boolean;
    error: Error | null;
    offline: boolean;
    sync: 'idle' | 'busy' | 'error' | 'done';
    synchronize: () => Promise<void>;
    reconcile: () => Promise<CheckoutReadResult>;
    termsDiffer: boolean;
    termsReady: boolean;
    verification: TermsVerification;
    confirmTerms: () => void;
    continuePayment: () => void;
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
    const [verification, setVerification] = useState<TermsVerification>('idle');
    const [acceptedTerms, setAcceptedTerms] = useState('');
    const resetStatus = (): void => {
        initial.current = null;
        setVerification('idle');
        setAcceptedTerms('');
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
    const autoRedirected = useRef<string | null>(null);
    const { mutateAsync } = useCreateCheckout();
    const id = ready ? checkout?.orderId : null;
    const status: CheckoutStatus | null = declined
        ? 'failed'
        : snapshot?.status ?? (id ? 'queued' : null);
    const terminal = isTerminal(status);
    const termsDiffer = Boolean(
        checkout && snapshot && checkoutTermsDiffer(checkout, snapshot),
    );
    const termsReady =
        !termsDiffer ||
        (!!checkout?.orderId &&
            !!snapshot &&
            acceptedTerms === checkoutTermsKey(checkout.orderId, snapshot));
    const canReview =
        ready &&
        !terminal &&
        !error &&
        verification === 'idle' &&
        snapshot?.status !== 'reconciliation_required';
    const verifiedLink =
        canReview && snapshot
            ? checkoutLink(snapshot.checkoutUrl, snapshot.provider)
            : null;
    const link = verifiedLink && termsReady ? verifiedLink : null;
    const unsafeUrl = Boolean(canReview && snapshot?.checkoutUrl && !verifiedLink);
    const confirmTerms = (): void => {
        if (
            canReview &&
            checkout?.orderId &&
            snapshot &&
            monitor.current?.canUse(snapshot)
        )
            setAcceptedTerms(checkoutTermsKey(checkout.orderId, snapshot));
    };
    const continuePayment = (): void => {
        if (link && snapshot && checkout && monitor.current?.canUse(snapshot)) {
            markPaymentHandoff(checkout.userId, snapshot.orderId, checkout.requestId);
            window.location.assign(link);
        }
    };

    useEffect(() => {
        if (signedOut) {
            clearPaymentSession();
            clearPaymentHandoffs();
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

        const restore = (): void => {
            if (controller.signal.aborted) return;
            setCheckout(userId ? readCheckoutContext(userId) : null);
            setScope({ userId, signal: controller.signal });
        };

        busy.current = false;
        synced.current = null;
        autoRedirected.current = null;
        if (userId && hasLegacyCheckout()) {
            withCheckoutLock(userId, guard =>
                guard(() => {
                    if (controller.signal.aborted) return false;
                    readCheckoutContext(userId, true);

                    return true;
                }),
            )
                .catch(() => {
                    if (!controller.signal.aborted)
                        setNotice(
                            'Could not migrate the saved payment. Check browser storage.',
                        );
                })
                .then(restore);
        } else restore();
        resetStatus();
        setNotice('');
        setActivity(null);
        setSync('idle');

        return () => {
            sessionSignal.removeEventListener('abort', abort);
            abort();
        };
    }, [userId, signedOut, client]);

    const reconcile = useCallback(async (): Promise<CheckoutReadResult> => {
        return monitor.current?.read() ?? { outcome: 'missing' };
    }, []);

    useEffect(() => {
        if (!ready || !checkout?.orderId || terminal || !scope) return undefined;
        const watch = monitorCheckout(
            checkout,
            scope.signal,
            initial.current,
            value => {
                const key = checkoutTermsKey(value.orderId, value);

                setAcceptedTerms(previous => (previous === key ? previous : ''));
                initial.current = value;
                setSnapshot(value);
                setError(null);
            },
            setError,
            setVerification,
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

        const url = new URL(window.location.href);

        if (url.pathname + url.search === paymentCancelReturnHref) {
            if (id && checkout && hasPaymentHandoff(userId, id, checkout.requestId))
                clearPaymentHandoff(userId);
            window.history.replaceState(null, '', accountSettingsHref);
        }
        if (consumePaymentReturn(url, id)) reconcile();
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
        const currentSession = (): boolean =>
            !signal.aborted &&
            client.getQueryData<Me>(currentUserQueryKey)?.userId === userId;
        const { planId, provider, requestId, autoRenew } = attempt;
        const reserved = (): boolean => {
            const saved = readCheckoutContext(userId);

            return (
                currentSession() &&
                saved?.requestId === requestId &&
                saved.orderId === null &&
                !saved.conflict &&
                saved.provider === provider &&
                saved.planId === planId &&
                saved.autoRenew === autoRenew &&
                saved.confirmedPrice === attempt.confirmedPrice &&
                saved.paymentMethodId === attempt.paymentMethodId
            );
        };
        const reserve = (): boolean => {
            if (!currentSession()) return false;
            if (retry) return reserved();

            return !readCheckoutContext(userId) && saveCheckoutContext(attempt);
        };
        const accept = (
            response: SubscriptionCheckoutDto,
            allowAutoRedirect: boolean,
        ): boolean => {
            if (!reserved() || !isOrderId(response?.orderId)) return false;
            const saved = { ...attempt, orderId: response.orderId };

            if (!saveCheckoutContext(saved)) {
                setNotice(
                    'Unable to save the order. Contact support before trying again.',
                );

                return true;
            }
            const value = parseCheckout(response, saved);

            initial.current = value;
            if (value && !isTerminal(value.status) && checkoutTermsDiffer(attempt, value))
                setVerification('checking');
            setSnapshot(value);
            setCheckout(saved);
            if (
                allowAutoRedirect &&
                value &&
                canAutoOpenCheckout(attempt, value) &&
                !isTerminal(value.status) &&
                value.status !== 'reconciliation_required' &&
                autoRedirected.current !== value.orderId
            ) {
                const href = checkoutLink(value.checkoutUrl, value.provider);

                if (href) {
                    autoRedirected.current = value.orderId;
                    markPaymentHandoff(saved.userId, value.orderId, saved.requestId);
                    window.location.assign(href);
                }
            }

            return true;
        };
        const reject = (reason: unknown): boolean => {
            if (!reserved()) return false;
            const code = isAxiosError(reason) ? reason.response?.status : undefined;

            if (code === HttpStatusCode.Conflict) {
                const blocked = { ...attempt, conflict: true };

                saveCheckoutContext(blocked);
                setCheckout(blocked);
            } else if (!retry && code && rejected.has(code)) {
                if (!removeCheckoutContext(userId)) return false;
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

            return true;
        };

        try {
            const completed = await withCheckoutLock(userId, async guard => {
                if (!(await guard(reserve)) || !reserved()) return false;
                setCheckout(attempt);
                let response: SubscriptionCheckoutDto;

                try {
                    response = await mutateAsync({
                        planId,
                        provider,
                        requestId,
                        autoRenew,
                        signal,
                    });
                } catch (reason) {
                    return guard(() => reject(reason));
                }

                return guard(() => accept(response, !retry));
            });

            if (!completed && currentSession() && !readCheckoutContext(userId)) {
                setNotice(
                    'Cannot reserve this payment. Check other tabs and browser storage.',
                );
            }
        } catch {
            if (currentSession())
                setNotice('Could not reserve this payment. Check your browser storage.');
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
                autoRenew: true,
                confirmedPrice: plan.price,
                orderId: null,
            },
            false,
        );
    };
    const recover = async (): Promise<void> => {
        if (!checkout || checkout.conflict || checkout.orderId || declined) return;
        await submit(checkout, true);
    };

    const acknowledge = async (): Promise<void> => {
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
            !checkout ||
            !scope ||
            scope.signal.aborted ||
            (status === 'succeeded' && sync !== 'done')
        )
            return;
        try {
            const removed = await withCheckoutLock(userId, guard =>
                guard(() => {
                    if (scope.signal.aborted) return false;
                    const saved = readCheckoutContext(userId, true);

                    return (
                        saved?.requestId === checkout.requestId &&
                        saved.orderId === id &&
                        removeCheckoutContext(userId)
                    );
                }),
            );

            if (!removed || scope.signal.aborted) return;
            clearPaymentHandoff(userId);
        } catch {
            if (!scope.signal.aborted)
                setNotice('Could not clear this payment. Check your browser storage.');

            return;
        }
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
        unsafeUrl: ready ? unsafeUrl : false,
        error: ready ? error : null,
        offline,
        sync,
        synchronize,
        reconcile,
        termsDiffer: canReview && termsDiffer,
        termsReady,
        verification: ready ? verification : 'idle',
        confirmTerms,
        continuePayment,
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
