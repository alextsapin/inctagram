'use client';

import { useState } from 'react';

import { useQueryClient } from '@tanstack/react-query';

import { profileQueryKeys } from '@/entities/profile';
import {
    formatSubscriptionType,
    useCancelSubscription,
    usePlans,
    type CurrentSubscription as CurrentSubscriptionData,
} from '@/entities/subscription';
import { formatNumericDate } from '@/shared/lib';
import { Alert } from '@/shared/ui/alert';
import { Button } from '@/shared/ui/button';
import { Confirmation } from '@/shared/ui/confirmation';

import css from './current-subscription.module.scss';

// Текст предварительный: согласовать с PM/QA.
const CANCEL_ERROR_MESSAGE = 'Something went wrong. Please try again.';

type Props = {
    subscription: CurrentSubscriptionData;
};

export const CurrentSubscription = ({ subscription }: Props): React.JSX.Element => {
    const plansQuery = usePlans();
    const cancelSubscription = useCancelSubscription();
    const queryClient = useQueryClient();
    const [isConfirmOpen, setIsConfirmOpen] = useState(false);

    const plan = plansQuery.data?.items.find(item => item.id === subscription.planId);
    // Тариф мог исчезнуть из каталога, пока подписка ещё действует:
    // показываем сырое значение, а не роняем блок
    const planName = plan
        ? formatSubscriptionType(plan.subscriptionType)
        : subscription.planId;
    const statusText =
        subscription.status === 'CANCELLED' ? 'Cancellation scheduled' : 'Active';
    const nextPayment = subscription.nextPaymentAt
        ? formatNumericDate(subscription.nextPaymentAt)
        : '—';

    const handleConfirm = (): void => {
        setIsConfirmOpen(false);
        // Подписку и canPurchase обновляет сам хук отмены, профиль — по требованию тикета
        cancelSubscription.mutate(undefined, {
            onSuccess: () =>
                queryClient.invalidateQueries({ queryKey: profileQueryKeys.own() }),
        });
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
                            {formatNumericDate(subscription.endsAt)}
                        </dd>
                    </div>
                    <div className={css.row}>
                        <dt className={css.term}>Next payment</dt>
                        <dd className={css.value}>{nextPayment}</dd>
                    </div>
                </dl>
            </div>

            {subscription.canCancel && (
                <Button
                    variant="outlined"
                    className={css.cancel}
                    disabled={cancelSubscription.isPending}
                    onClick={() => setIsConfirmOpen(true)}
                >
                    Cancel subscription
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
                open={isConfirmOpen}
                title="Cancel subscription?"
                text="Confirm cancellation of your current subscription."
                confirmText="Cancel"
                cancelText="Keep plan"
                onConfirm={handleConfirm}
                onCancel={() => setIsConfirmOpen(false)}
                onClose={() => setIsConfirmOpen(false)}
            />
        </section>
    );
};
