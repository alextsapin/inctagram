'use client';

import { useId, useState } from 'react';

import { usePlans, useCurrentSubscription } from '@/entities/subscription';
import { PaymentButtons, PaymentResult } from '@/features/manage-subscription';
import { Button } from '@/shared/ui/button';
import { RadioGroup } from '@/shared/ui/radio';
import { Skeleton } from '@/shared/ui/skeleton';

import css from './account-management.module.scss';

export const AccountManagement = (): React.JSX.Element => {
    const current = useCurrentSubscription();
    const plans = usePlans();
    const [type, setType] = useState('PERSONAL');
    const [planId, setPlanId] = useState<string | null>(null);
    const [methodId, setMethodId] = useState<string>();
    const typeTitle = useId();
    const planTitle = useId();
    const active = Boolean(current.data?.subscription);
    const accountType = active ? 'BUSINESS' : type;
    const items = plans.data?.items ?? [];
    const plan = items.find(item => item.id === planId) ?? items[0];
    const options = items.map(item => ({
        value: item.id,
        label: `${new Intl.NumberFormat('en', {
            style: 'currency',
            currency: item.currency,
            minimumFractionDigits: 0,
        }).format(item.price)} per ${item.durationDays} ${
            item.durationDays === 1 ? 'day' : 'days'
        }`,
    }));
    const catalog = (): React.JSX.Element => {
        if (current.isError || plans.isError)
            return (
                <div role="alert">
                    Could not load subscription options.{' '}
                    <Button
                        onClick={() => {
                            current.refetch();
                            plans.refetch();
                        }}
                    >
                        Retry
                    </Button>
                </div>
            );
        if (current.isPending || plans.isPending)
            return (
                <div role="status" aria-label="Loading subscription options">
                    <Skeleton />
                </div>
            );

        return (
            <>
                {/* CurrentSubscription extension point for task 7. */}
                <section className={css.section}>
                    <h2 className={css.title} id={typeTitle}>
                        Account type:
                    </h2>
                    <div className={css.box}>
                        <RadioGroup
                            options={[
                                {
                                    value: 'PERSONAL',
                                    label: 'Personal',
                                    disabled: active,
                                },
                                { value: 'BUSINESS', label: 'Business' },
                            ]}
                            value={accountType}
                            onChange={setType}
                            name="accountType"
                            labelledBy={typeTitle}
                        />
                    </div>
                </section>
                {accountType === 'BUSINESS' && current.data.canPurchase && (
                    <section className={css.section}>
                        <h2 className={css.title} id={planTitle}>
                            Your subscription costs:
                        </h2>
                        <div className={css.box}>
                            {plan ? (
                                <RadioGroup
                                    options={options}
                                    value={plan.id}
                                    onChange={setPlanId}
                                    name="subscriptionPlan"
                                    labelledBy={planTitle}
                                />
                            ) : (
                                <p className={css.empty}>
                                    No subscription plans available
                                </p>
                            )}
                        </div>
                        {plan && (
                            <PaymentButtons
                                key={JSON.stringify(plan)}
                                plan={plan}
                                preferredMethod={methodId}
                            />
                        )}
                    </section>
                )}
            </>
        );
    };

    return (
        <div className={css.root}>
            {catalog()}
            <PaymentResult
                onBack={(previousPlan, previousMethod) => {
                    setType('BUSINESS');
                    setPlanId(previousPlan);
                    setMethodId(previousMethod);
                    current.refetch();
                }}
            />
        </div>
    );
};
