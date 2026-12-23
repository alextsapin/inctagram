'use client';

import { useState } from 'react';

import type { CheckoutContext } from '@/entities/subscription';
import { Button } from '@/shared/ui/button';
import { Modal } from '@/shared/ui/modal';

import { useSubscriptionPayment } from '../model/PaymentProvider';

const resultText = {
    PENDING: {
        title: 'Processing',
        message: 'Payment is being processed',
        action: 'Close',
    },
    PAID: { title: 'Success', message: 'Payment was successful!', action: 'OK' },
    FAILED: {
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
    const [hidden, setHidden] = useState('');
    const [dismissedAttempt, setDismissedAttempt] = useState<CheckoutContext>();

    if (!checkout || !status) {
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
                    <Button
                        disabled={payment.activity === 'recovering'}
                        onClick={payment.recover}
                    >
                        {payment.activity === 'recovering'
                            ? 'Checking checkout…'
                            : 'Review payment options'}
                    </Button>
                    <Button variant="text" onClick={() => setDismissedAttempt(checkout)}>
                        Dismiss
                    </Button>
                </div>
            );
        }

        return payment.notice ? <p role="status">{payment.notice}</p> : null;
    }
    const key = checkout.requestId + status;
    const pending = status === 'PENDING';
    const paid = status === 'PAID';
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
                <p role="status">{message}</p>
                {payment.notice && <p>{payment.notice}</p>}
                {pending && (
                    <>
                        {payment.offline && (
                            <p role="status">
                                Offline. Payment status will update when you reconnect.
                            </p>
                        )}
                        {payment.error && (
                            <p role="alert">Could not check payment status.</p>
                        )}
                        <Button variant="text" onClick={() => payment.reconcile()}>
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
