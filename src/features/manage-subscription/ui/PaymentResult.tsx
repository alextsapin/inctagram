'use client';

import { useEffect, useRef, useState } from 'react';

import {
    checkoutBusy,
    type CheckoutContext,
    type CheckoutStatus,
} from '@/entities/subscription';
import { formatBillingAmount } from '@/shared/lib';
import { Alert } from '@/shared/ui/alert';
import { Button } from '@/shared/ui/button';
import { Modal } from '@/shared/ui/modal';
import { Spinner } from '@/shared/ui/spinner';

import { checkoutTermsKey, isExpectedYookassaRubleCharge } from '../model/checkoutTerms';
import { useSubscriptionPayment } from '../model/PaymentProvider';
import { providerConfigured } from '../model/paymentReturn';

import styles from './payment-result.module.scss';
import { PaymentSuccessModal } from './PaymentStatusModal';

const LOCK_CHECK_MS = 500;

const TermsAlert = ({ visible }: { visible: boolean }): React.JSX.Element | null => {
    const [dismissed, setDismissed] = useState(false);

    if (!visible || dismissed) return null;

    return (
        <Alert
            open
            position="inline"
            type="error"
            message="Payment conditions differ from the confirmed plan. Review the amount and auto-renewal before continuing. If you don't agree, close this window without paying."
            onClose={() => setDismissed(true)}
        />
    );
};

function useOtherTab(userId?: string): boolean {
    const [held, setHeld] = useState(false);

    useEffect(() => {
        if (!userId) return undefined;
        let stopped = false;
        let timer: ReturnType<typeof setTimeout>;
        const check = async (): Promise<void> => {
            const locked = await checkoutBusy(userId).catch(() => false);

            if (stopped) return;
            setHeld(locked);
            timer = setTimeout(check, LOCK_CHECK_MS);
        };

        check();

        return () => {
            stopped = true;
            clearTimeout(timer);
        };
    }, [userId]);

    return !!userId && held;
}

const resultText = {
    queued: { title: 'Processing', message: 'Preparing your payment…', action: 'Close' },
    reconciliation_required: {
        title: 'Processing',
        message: 'Verifying your payment. Please do not start another payment.',
        action: 'Close',
    },
    canceled: {
        title: 'Payment canceled',
        message: 'Your payment was canceled.',
        action: 'Back to payment',
    },
    pending: {
        title: 'Processing',
        message: 'Payment is being processed',
        action: 'Close',
    },
    failed: {
        title: 'Error',
        message: 'Transaction failed. Please try again.',
        action: 'Back to payment',
    },
};

function checkMessage(status: CheckoutStatus, canContinue: boolean): string {
    if (status === 'queued') return 'Your payment is being prepared. Please wait.';
    if (status === 'reconciliation_required')
        return 'Payment verification is still in progress.';

    return canContinue
        ? 'Payment is still pending. You can continue your payment.'
        : 'Payment is still pending. Please check again later.';
}

export const PaymentActions = ({
    surface = 'settings',
}: {
    surface?: 'settings' | 'result';
}): React.JSX.Element => {
    const resultPage = surface === 'result';
    const payment = useSubscriptionPayment();
    const { status, link, verification, error } = payment;
    const [feedback, setFeedback] = useState<{
        status: CheckoutStatus;
        outcome: 'ok' | 'error';
    }>();
    const [checking, setChecking] = useState(false);
    const busy = useRef(false);
    const verifying = verification === 'checking';
    const label = resultPage && (error || payment.offline) ? 'Retry' : 'Check status';

    useEffect(() => {
        setFeedback(previous => (previous?.status === status ? previous : undefined));
    }, [status]);

    const check = async (): Promise<void> => {
        if (busy.current || verifying) return;
        busy.current = true;
        setFeedback(undefined);
        setChecking(true);
        try {
            const result = await payment.reconcile();

            if ('status' in result) setFeedback(result);
        } finally {
            busy.current = false;
            setChecking(false);
        }
    };

    let message = '';
    let failed = false;

    if (!checking && !verifying && !(resultPage && payment.offline)) {
        if (resultPage && error) {
            failed = true;
            message = 'Could not check your payment status. Please try again.';
        } else if (feedback?.status === status && feedback.outcome === 'error') {
            failed = true;
            message = 'Could not check payment status. Please try again.';
        } else if (error) {
            failed = true;
            message =
                verification === 'failed'
                    ? 'Could not verify payment conditions. Use Check status to try again.'
                    : 'Could not check payment status.';
        } else if (feedback?.status === status) {
            message = checkMessage(status, !resultPage && Boolean(link));
        }
    }

    return (
        <>
            <div className={resultPage ? styles['result-actions'] : styles.actions}>
                {!resultPage && link && (
                    <Button className={styles.continue} onClick={payment.continuePayment}>
                        Continue payment
                    </Button>
                )}
                <Button
                    className={resultPage ? styles.retry : styles['check-status']}
                    variant="text"
                    disabled={verifying || checking}
                    aria-busy={checking}
                    onClick={check}
                >
                    {checking ? (
                        <>
                            <Spinner size={16} color="accent" />
                            Checking status...
                        </>
                    ) : (
                        label
                    )}
                </Button>
            </div>
            <p className={styles.feedback} role={failed ? 'alert' : 'status'}>
                {message}
            </p>
        </>
    );
};

export const PaymentResult = ({
    onBack,
}: {
    onBack: (planId: number, methodId: number) => void;
}): React.JSX.Element | null => {
    const payment = useSubscriptionPayment();
    const { checkout, status } = payment;
    const isVerifyingTerms = payment.verification === 'checking';
    const [hidden, setHidden] = useState('');
    const [dismissedAttempt, setDismissedAttempt] = useState<CheckoutContext>();

    const otherTab = useOtherTab(
        !status && !payment.activity && !checkout?.conflict
            ? checkout?.userId
            : undefined,
    );

    if (!checkout || !status) {
        if (otherTab)
            return (
                <p role="status">
                    Payment is being processed in another tab. Waiting for the order…
                </p>
            );
        if (payment.activity === 'creating')
            return <p role="status">Creating checkout…</p>;
        if (checkout) {
            if (dismissedAttempt === checkout) {
                return (
                    <Button onClick={() => setDismissedAttempt(undefined)}>
                        View checkout status
                    </Button>
                );
            }

            return (
                <div>
                    <p role="status">
                        Could not confirm checkout creation. New payments are blocked
                        until the previous attempt is verified. Request ID: <wbr />
                        {checkout.requestId}
                    </p>
                    {payment.notice && <p role="status">{payment.notice}</p>}
                    {checkout.conflict || !providerConfigured(checkout.provider) ? (
                        <p role="alert">
                            {checkout.conflict
                                ? 'This request expired or was already used.'
                                : 'Payment provider unavailable.'}{' '}
                            Contact support with the request ID.
                        </p>
                    ) : (
                        <Button
                            disabled={payment.activity === 'recovering'}
                            onClick={payment.recover}
                        >
                            {payment.activity === 'recovering'
                                ? 'Checking checkout…'
                                : 'Retry same payment'}
                        </Button>
                    )}
                    <Button variant="text" onClick={() => setDismissedAttempt(checkout)}>
                        Dismiss
                    </Button>
                </div>
            );
        }

        return payment.notice ? <p role="status">{payment.notice}</p> : null;
    }
    if (status === 'succeeded') return <PaymentSuccessModal />;
    const pending = ['queued', 'pending', 'reconciliation_required'].includes(status);
    const expectedRubles = Boolean(
        payment.snapshot && isExpectedYookassaRubleCharge(checkout, payment.snapshot),
    );
    const key = checkout.requestId + (pending ? 'processing' : status);
    const { title, message, action } = resultText[status];
    const done = (): void => {
        if (pending) setHidden(key);
        else {
            onBack(checkout.planId, checkout.paymentMethodId);
            payment.acknowledge();
        }
    };

    return (
        <>
            {hidden === key && (
                <Button onClick={() => setHidden('')}>View payment status</Button>
            )}
            <Modal
                open={hidden !== key}
                onClose={() => setHidden(key)}
                title={title}
                actions={
                    <Button fullWidth onClick={done}>
                        {action}
                    </Button>
                }
            >
                <p role="status">
                    {isVerifyingTerms ? 'Verifying payment conditions…' : message}
                </p>
                {payment.notice && <p>{payment.notice}</p>}
                {pending && (
                    <>
                        {payment.verification === 'idle' && payment.snapshot && (
                            <p>
                                {formatBillingAmount(
                                    payment.snapshot.amount,
                                    payment.snapshot.currency,
                                )}
                            </p>
                        )}
                        {payment.snapshot && (
                            <TermsAlert
                                key={checkoutTermsKey(
                                    payment.snapshot.orderId,
                                    payment.snapshot,
                                )}
                                visible={payment.termsDiffer && !expectedRubles}
                            />
                        )}
                        {payment.termsDiffer && expectedRubles && (
                            <p className={styles.hint} role="status">
                                You will be charged in rubles. Please check the amount
                                before continuing.
                            </p>
                        )}
                        {payment.termsDiffer && payment.snapshot && (
                            <>
                                <p>
                                    Auto-renewal:{' '}
                                    {payment.snapshot.autoRenew ? 'on' : 'off'}
                                </p>
                                <p className={styles.request}>
                                    Request ID: <wbr />
                                    {checkout.requestId}
                                </p>
                                {!payment.termsReady && (
                                    <Button
                                        className={styles.confirm}
                                        onClick={payment.confirmTerms}
                                    >
                                        Confirm payment conditions
                                    </Button>
                                )}
                            </>
                        )}
                        {hidden !== key && (
                            <PaymentActions
                                key={`${checkout.userId}:${checkout.requestId}:${checkout.orderId}`}
                            />
                        )}
                        {!payment.error && payment.unsafeUrl && (
                            <p role="alert">
                                The payment page could not be opened safely. You can still
                                check the status.
                            </p>
                        )}
                        {payment.offline && (
                            <p role="status">
                                Offline. Payment status will update when you reconnect.
                            </p>
                        )}
                    </>
                )}
            </Modal>
        </>
    );
};
