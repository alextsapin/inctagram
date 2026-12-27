'use client';

import { useEffect, useState } from 'react';

import { checkoutBusy, type CheckoutContext } from '@/entities/subscription';
import { formatBillingAmount } from '@/shared/lib';
import { Alert } from '@/shared/ui/alert';
import { Button } from '@/shared/ui/button';
import { Modal } from '@/shared/ui/modal';

import { checkoutTermsKey, isExpectedYookassaRubleCharge } from '../model/checkoutTerms';
import { useSubscriptionPayment } from '../model/PaymentProvider';
import { providerConfigured } from '../model/paymentReturn';

import styles from './payment-result.module.scss';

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
    succeeded: { title: 'Success', message: 'Payment was successful!', action: 'OK' },
    failed: {
        title: 'Error',
        message: 'Transaction failed. Please try again.',
        action: 'Back to payment',
    },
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
    const pending = ['queued', 'pending', 'reconciliation_required'].includes(status);
    const expectedRubles = Boolean(
        payment.snapshot && isExpectedYookassaRubleCharge(checkout, payment.snapshot),
    );
    const key = checkout.requestId + (pending ? 'processing' : status);
    const paid = status === 'succeeded';
    const { title, message, action } = resultText[status];
    const done = (): void => {
        if (pending || (paid && payment.sync !== 'done')) setHidden(key);
        else {
            if (!paid) onBack(checkout.planId, checkout.paymentMethodId);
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
                onClose={() => {
                    if (paid && payment.sync === 'done') payment.acknowledge();
                    else setHidden(key);
                }}
                title={title}
                actions={
                    <Button
                        fullWidth
                        disabled={paid && payment.sync !== 'done'}
                        onClick={done}
                    >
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
                        {payment.link && (
                            <Button
                                className={styles.continue}
                                onClick={payment.continuePayment}
                            >
                                Continue payment
                            </Button>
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
                        {payment.error && !isVerifyingTerms && (
                            <p role="alert">
                                {payment.verification === 'failed'
                                    ? 'Could not verify payment conditions. Use Check status to try again.'
                                    : 'Could not check payment status.'}
                            </p>
                        )}
                        <Button
                            className={styles['check-status']}
                            variant="text"
                            disabled={isVerifyingTerms}
                            onClick={() => payment.reconcile()}
                        >
                            Check status
                        </Button>
                    </>
                )}
                {paid && payment.sync === 'error' && (
                    <div role="alert">
                        Could not update account data.{' '}
                        <Button onClick={() => payment.synchronize()}>Retry</Button>
                    </div>
                )}
            </Modal>
        </>
    );
};
