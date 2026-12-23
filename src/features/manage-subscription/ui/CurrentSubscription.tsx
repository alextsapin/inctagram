'use client';

import { useState } from 'react';

import {
    type CurrentSubscription as CurrentSubscriptionData,
    type Plan,
} from '@/entities/subscription';
import { formatNumericDate } from '@/shared/lib';
import { Alert } from '@/shared/ui/alert';
import { Button } from '@/shared/ui/button';
import { Confirmation } from '@/shared/ui/confirmation';

import { useCancelCurrentSubscription } from '../model/useCancelCurrentSubscription';

import css from './current-subscription.module.scss';

// Текст предварительный: согласовать с PM/QA.
const CANCEL_ERROR_MESSAGE = 'Something went wrong. Please try again.';

type Props = {
    subscription: CurrentSubscriptionData;
    plan?: Plan;
};

export const CurrentSubscription = ({ subscription, plan }: Props): React.JSX.Element => {
    const cancelSubscription = useCancelCurrentSubscription();
    const [isConfirmOpen, setIsConfirmOpen] = useState(false);

    // Тариф мог исчезнуть из каталога, пока подписка ещё действует:
    // показываем сырое значение, а не роняем блок
    const planName = plan?.name ?? subscription.planId;
    const renewalLabel = subscription.autoRenew ? 'Auto-renewal on' : 'Auto-renewal off';
    const statusText = subscription.autoRenew === null ? '—' : renewalLabel;
    const nextPayment = subscription.nextPaymentAt
        ? formatNumericDate(subscription.nextPaymentAt)
        : '—';

    const handleConfirm = (): void => {
        setIsConfirmOpen(false);
        if (subscription.autoRenew === true) cancelSubscription.mutate();
    };

    return (
        <section className={css.section}>
            <h2 className={css.title}>Your subscription:</h2>
            <div className={css.box}>
                <p className={css.plan}>
                    {planName} <span className={css.status}>{statusText}</span>
                </p>
                <dl className={css.details}>
                    <div className={css.row}>
                        <dt className={css.term}>Expire at</dt>
                        <dd className={css.value}>
                            {subscription.endsAt
                                ? formatNumericDate(subscription.endsAt)
                                : '—'}
                        </dd>
                    </div>
                    <div className={css.row}>
                        <dt className={css.term}>Next payment</dt>
                        <dd className={css.value}>{nextPayment}</dd>
                    </div>
                </dl>
            </div>

            {subscription.autoRenew === true && (
                <Button
                    variant="outlined"
                    className={css.cancel}
                    disabled={cancelSubscription.isPending}
                    onClick={() => setIsConfirmOpen(true)}
                >
                    Turn off auto-renewal
                </Button>
            )}

            {cancelSubscription.isError && (
                <Alert
                    open
                    onClose={() => cancelSubscription.reset()}
                    type="error"
                    message={CANCEL_ERROR_MESSAGE}
                />
            )}

            <Confirmation
                open={isConfirmOpen && subscription.autoRenew === true}
                disabled={cancelSubscription.isPending}
                title="Turn off auto-renewal?"
                text="Disable automatic payments for your subscription?"
                confirmText="Turn off"
                cancelText="Keep auto-renewal"
                onConfirm={handleConfirm}
                onCancel={() => setIsConfirmOpen(false)}
                onClose={() => setIsConfirmOpen(false)}
            />
        </section>
    );
};
