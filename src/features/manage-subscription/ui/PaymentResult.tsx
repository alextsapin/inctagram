'use client';

import { useState } from 'react';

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
    onBack: (planId: string, methodId: string) => void;
}): React.JSX.Element | null => {
    const payment = useSubscriptionPayment();
    const { checkout, status } = payment;
    const [hidden, setHidden] = useState('');

    if (!checkout || !status) {
        if (payment.creating) return <p role="status">Creating checkout…</p>;

        return payment.notice ? (
            <div role="alert">
                {payment.notice}{' '}
                {checkout && (
                    <Button onClick={payment.finish}>Review payment options</Button>
                )}
            </div>
        ) : null;
    }
    const key = checkout.checkoutId + status;
    const pending = status === 'PENDING';
    const paid = status === 'PAID';
    const { title, message, action } = resultText[status];
    const done = (): void => {
        if (pending || (paid && payment.sync !== 'done')) setHidden(key);
        else {
            if (!paid) onBack(checkout.planId, checkout.paymentMethodId);
            payment.finish();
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
                    if (paid && payment.sync === 'done') payment.finish();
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
