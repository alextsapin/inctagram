'use client';

import { useState } from 'react';

import { Button } from '@/shared/ui/button';
import { Modal } from '@/shared/ui/modal';

import { useSubscriptionPayment } from '../model/PaymentProvider';

export const PaymentSuccessModal = (): React.JSX.Element | null => {
    const payment = useSubscriptionPayment();
    const { checkout, status } = payment;
    const [hidden, setHidden] = useState('');

    if (!checkout?.orderId || status !== 'succeeded') return null;

    const key = `${checkout.requestId}succeeded`;
    const synced = payment.sync === 'done';
    const done = (): void => {
        if (synced) payment.acknowledge();
        else setHidden(key);
    };

    return (
        <>
            {hidden === key && (
                <Button onClick={() => setHidden('')}>View payment status</Button>
            )}
            <Modal
                open={hidden !== key}
                onClose={() => {
                    if (synced) payment.acknowledge();
                    else setHidden(key);
                }}
                title="Success"
                actions={
                    <Button fullWidth disabled={!synced} onClick={done}>
                        OK
                    </Button>
                }
            >
                <p role="status">Payment was successful!</p>
                {payment.notice && <p>{payment.notice}</p>}
                {payment.sync === 'error' && (
                    <div role="alert">
                        Could not update account data.{' '}
                        <Button onClick={() => payment.synchronize()}>Retry</Button>
                    </div>
                )}
            </Modal>
        </>
    );
};
