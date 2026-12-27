'use client';

import { useEffect, useRef, useState } from 'react';

import { Button } from '@/shared/ui/button';
import { Modal } from '@/shared/ui/modal';
import { Spinner } from '@/shared/ui/spinner';

import { hasPaymentHandoff, PAYMENT_CONFIRMATION_HINT_MS } from '../model/paymentHandoff';
import { useSubscriptionPayment } from '../model/PaymentProvider';

import styles from './payment-status.module.scss';

const waiting = new Set(['queued', 'pending', 'reconciliation_required']);

export const PaymentStatusModal = ({
    surface,
}: {
    surface: 'profile' | 'settings';
}): React.JSX.Element | null => {
    const payment = useSubscriptionPayment();
    const paymentRef = useRef(payment);

    paymentRef.current = payment;
    const { checkout, status, snapshot } = payment;
    const [hidden, setHidden] = useState('');
    const [slow, setSlow] = useState(false);
    const [closeIntent, setCloseIntent] = useState('');
    const syncRef = useRef(payment.sync);
    const attemptKey =
        checkout?.requestId && checkout.orderId
            ? `${checkout.requestId}${checkout.orderId}`
            : '';
    const successKey = `${checkout?.requestId ?? ''}succeeded`;
    const processingKey = `${checkout?.requestId ?? ''}processing`;
    const showSuccess = Boolean(checkout?.orderId && status === 'succeeded');
    const showProcessing = Boolean(
        surface === 'profile' &&
            checkout?.userId &&
            checkout.orderId &&
            snapshot &&
            waiting.has(snapshot.status) &&
            hasPaymentHandoff(checkout.userId, checkout.orderId, checkout.requestId) &&
            !showSuccess,
    );
    const key = showSuccess ? successKey : processingKey;

    useEffect(() => {
        setCloseIntent('');
        setHidden('');
        setSlow(false);
    }, [checkout?.requestId, checkout?.orderId]);

    useEffect(() => {
        if (!showProcessing || hidden === processingKey) return undefined;
        const timer = setTimeout(() => setSlow(true), PAYMENT_CONFIRMATION_HINT_MS);

        return () => clearTimeout(timer);
    }, [showProcessing, hidden, processingKey, checkout?.orderId, checkout?.requestId]);

    useEffect(() => {
        const previous = syncRef.current;

        syncRef.current = payment.sync;
        if (!attemptKey || closeIntent !== attemptKey) return;
        if (payment.sync === 'done') paymentRef.current.acknowledge();
        if (payment.sync === 'error' && previous !== 'error') setHidden('');
    }, [payment.sync, attemptKey, closeIntent]);

    if (!checkout?.orderId || (!showSuccess && !showProcessing)) return null;

    const synced = payment.sync === 'done';
    const closeSuccess = (): void => {
        if (synced) payment.acknowledge();
        else {
            setCloseIntent(attemptKey);
            if (payment.sync !== 'error') setHidden(successKey);
        }
    };

    return (
        <>
            {surface === 'settings' && hidden === successKey && (
                <Button onClick={() => setHidden('')}>View payment status</Button>
            )}
            <Modal
                open={hidden !== key}
                onClose={showSuccess ? closeSuccess : () => setHidden(processingKey)}
                title={showSuccess ? 'Success' : 'Processing payment...'}
                actions={
                    showSuccess ? (
                        <Button fullWidth disabled={!synced} onClick={closeSuccess}>
                            OK
                        </Button>
                    ) : undefined
                }
            >
                {showSuccess ? (
                    <>
                        <p role="status">Payment was successful!</p>
                        {payment.notice && <p>{payment.notice}</p>}
                        {payment.sync === 'error' && (
                            <div role="alert">
                                Could not update account data.{' '}
                                <Button onClick={() => payment.synchronize()}>
                                    Retry
                                </Button>
                            </div>
                        )}
                    </>
                ) : (
                    <div className={styles.processing}>
                        <Spinner size={40} color="accent" />
                        <p className={styles.message} role="status">
                            {slow
                                ? 'Payment confirmation is taking longer than usual. You can close this window. We will continue checking your payment status.'
                                : 'Please wait while we confirm your payment.'}
                        </p>
                    </div>
                )}
            </Modal>
        </>
    );
};

export const PaymentSuccessModal = (): React.JSX.Element | null => (
    <PaymentStatusModal surface="settings" />
);
