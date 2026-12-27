'use client';

import { useEffect, useRef, useState } from 'react';

import { useRouter } from 'next/navigation';

import { useSession } from '@/entities/session';
import { isTerminal } from '@/entities/subscription';
import {
    PAYMENT_CONFIRMATION_HINT_MS,
    PaymentActions,
    useSubscriptionPayment,
} from '@/features/manage-subscription';
import {
    accountSettingsHref,
    navigationItems,
    paymentCancelReturnHref,
} from '@/shared/config/navigation';
import { Button } from '@/shared/ui/button';
import { Spinner } from '@/shared/ui/spinner';

import css from './payment-result-page.module.scss';

const Waiting = ({ onLeave }: { onLeave: () => void }): React.JSX.Element => {
    const { snapshot, error, offline } = useSubscriptionPayment();
    const [slow, setSlow] = useState(false);

    useEffect(() => {
        const timer = setTimeout(() => setSlow(true), PAYMENT_CONFIRMATION_HINT_MS);

        return () => clearTimeout(timer);
    }, []);

    let message = 'Please wait while we confirm your payment.';

    if (offline)
        message = 'You are offline. Payment status will update when you reconnect.';
    else if (slow)
        message =
            'Payment confirmation is taking longer than usual. You can go to Account Management. We will continue checking your payment status.';
    else if (snapshot?.status === 'queued')
        message = 'Your payment is being prepared. Please wait.';
    else if (snapshot?.status === 'reconciliation_required')
        message = 'We are verifying your payment. Please do not start another payment.';

    return (
        <>
            {!error && !offline && <Spinner size={40} color="accent" />}
            <h1 className={css.title}>Processing payment...</h1>
            {(!error || offline) && (
                <p role="status" aria-live="polite">
                    {message}
                </p>
            )}
            <Button className={css.account} onClick={onLeave}>
                Go to Account Management
            </Button>
            {(slow || error || offline) && <PaymentActions surface="result" />}
        </>
    );
};

export const PaymentResultPage = (): React.JSX.Element => {
    const session = useSession();
    const payment = useSubscriptionPayment();
    const router = useRouter();
    const leaving = useRef(false);
    const { checkout, ready, status } = payment;
    const owner = session.user?.userId;
    const restored =
        session.status === 'authenticated' && ready && payment.userId === owner;
    const order = restored && checkout?.userId === owner ? checkout : null;
    let destination: string | undefined;

    if (session.status === 'guest' || session.status === 'unauthorized')
        destination = '/sign-in';
    else if (restored) {
        if (!order?.orderId || status === 'failed' || status === 'canceled')
            destination = accountSettingsHref;
        else if (status === 'succeeded') destination = navigationItems.profile.href;
    }

    useEffect(() => {
        if (!destination || leaving.current) return;
        leaving.current = true;
        router.replace(destination);
    }, [destination, router]);

    const leave = (): void => {
        if (leaving.current) return;
        leaving.current = true;
        router.replace(paymentCancelReturnHref);
    };

    let content = <Spinner size={40} color="accent" />;

    if (session.status === 'api-error') {
        content = (
            <>
                <p role="alert">Failed to load profile.</p>
                <Button onClick={() => session.refetch()}>Retry</Button>
            </>
        );
    } else if (order?.orderId && !isTerminal(status)) {
        content = <Waiting key={order.requestId} onLeave={leave} />;
    }

    return (
        <section className={css.result} aria-label="Payment status">
            {content}
        </section>
    );
};
