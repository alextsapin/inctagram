'use client';

import { Fragment, useEffect, useId, useRef, useState } from 'react';

import { useQueryClient } from '@tanstack/react-query';
import Image from 'next/image';

import {
    plansApi,
    planQueryKeys,
    paymentMethodsApi,
    paymentMethodQueryKeys,
    subscriptionApi,
    subscriptionQueryKeys,
    usePaymentMethods,
    type PaymentMethod,
    type Plan,
} from '@/entities/subscription';
import { Button } from '@/shared/ui/button';
import { Checkbox } from '@/shared/ui/checkbox';
import { Modal } from '@/shared/ui/modal';
import { Spinner } from '@/shared/ui/spinner';

import { useSubscriptionPayment } from '../model/PaymentProvider';

import css from './payment.module.scss';

type Props = { plan: Plan; preferredMethod?: string };
function samePlan(a: Plan, b: Plan): boolean {
    return (
        a.id === b.id &&
        a.durationDays === b.durationDays &&
        a.currency === b.currency &&
        a.price === b.price &&
        a.subscriptionType === b.subscriptionType
    );
}

export const PaymentButtons = ({ plan, preferredMethod }: Props): React.JSX.Element => {
    const consentId = useId();
    const methods = usePaymentMethods(plan.id);
    const client = useQueryClient();
    const payment = useSubscriptionPayment();
    const [choice, setChoice] = useState<PaymentMethod | null>(null);
    const [agreed, setAgreed] = useState(false);
    const [problem, setProblem] = useState('');
    const [checking, setChecking] = useState(false);
    const busy = useRef(false);
    const alive = useRef(false);
    const revision = useRef(0);

    useEffect(() => {
        alive.current = true;

        return () => {
            alive.current = false;
            revision.current += 1;
        };
    }, []);
    useEffect(() => {
        revision.current += 1;
        setChoice(null);
        setAgreed(false);
    }, [payment.returnVersion]);
    const close = (): void => {
        setChoice(null);
        setAgreed(false);
    };
    const available = methods.data?.items ?? [];
    const selected = available.find(
        item => item.id === choice?.id && item.provider === choice.provider,
    );

    useEffect(() => {
        if (choice && (!selected || methods.isError)) {
            setChoice(null);
            setAgreed(false);
        }
    }, [choice, selected, methods.isError]);
    const confirm = async (): Promise<void> => {
        if (busy.current || !agreed || !selected || payment.checkout) return;
        busy.current = true;
        setChecking(true);
        const version = revision.current;

        try {
            const [catalog, providers, current] = await Promise.all([
                client.fetchQuery({
                    queryKey: planQueryKeys.list(),
                    queryFn: plansApi.getPlans,
                    staleTime: 0,
                }),
                client.fetchQuery({
                    queryKey: paymentMethodQueryKeys.byPlan(plan.id),
                    queryFn: () => paymentMethodsApi.getPaymentMethods(plan.id),
                    staleTime: 0,
                }),
                client.fetchQuery({
                    queryKey: subscriptionQueryKeys.current(),
                    queryFn: subscriptionApi.getCurrentSubscription,
                    staleTime: 0,
                }),
            ]);

            if (!alive.current || revision.current !== version) return;
            if (
                !current.canPurchase ||
                !catalog.items.some(item => samePlan(item, plan)) ||
                !providers.items.some(
                    item =>
                        item.id === selected.id && item.provider === selected.provider,
                )
            ) {
                setProblem('Payment options changed. Please review your selection.');

                return;
            }
            await payment.begin(plan, selected);
        } catch {
            if (alive.current)
                setProblem('Could not verify payment options. Please try again.');
        } finally {
            busy.current = false;
            if (alive.current) {
                setChecking(false);
                close();
            }
        }
    };

    if (methods.isError)
        return (
            <div role="alert">
                Could not load payment methods.{' '}
                <Button onClick={() => methods.refetch()}>Retry</Button>
            </div>
        );
    if (methods.isPending)
        return (
            <div role="status" aria-label="Loading payment methods">
                <Spinner />
            </div>
        );
    if (!available.length)
        return <p className={css.empty}>No payment methods available</p>;

    return (
        <>
            {problem && <p role="alert">{problem}</p>}
            <div className={css.providers}>
                {[...available]
                    .sort(
                        (a, b) =>
                            Number(a.provider === 'STRIPE') -
                            Number(b.provider === 'STRIPE'),
                    )
                    .map((method, index) => (
                        <Fragment key={method.id}>
                            {index > 0 && <span aria-hidden="true">Or</span>}
                            <Button
                                variant="outlined"
                                className={css.provider}
                                aria-label={
                                    method.provider === 'YOOKASSA'
                                        ? 'Pay with YooKassa'
                                        : `Pay with ${method.name}`
                                }
                                disabled={
                                    !payment.ready ||
                                    Boolean(payment.checkout) ||
                                    checking
                                }
                                data-preferred={
                                    method.id === preferredMethod || undefined
                                }
                                onClick={() => {
                                    setProblem('');
                                    setAgreed(false);
                                    setChoice(method);
                                }}
                            >
                                {method.provider === 'STRIPE' ? (
                                    <Image
                                        src="/assets/billing/stripe.svg"
                                        width={96}
                                        height={64}
                                        alt="Stripe"
                                    />
                                ) : (
                                    'YooKassa'
                                )}
                            </Button>
                        </Fragment>
                    ))}
            </div>
            <Modal
                open={Boolean(selected) && !payment.checkout}
                title="Create payment"
                onClose={() => {
                    if (!busy.current) close();
                }}
                actionsAlign="between"
                actions={
                    <>
                        <label htmlFor={consentId} className={css.consent}>
                            <Checkbox
                                id={consentId}
                                checked={agreed}
                                disabled={checking}
                                onChange={event => setAgreed(event.target.checked)}
                            />{' '}
                            I agree
                        </label>
                        <Button disabled={!agreed || checking} onClick={() => confirm()}>
                            OK
                        </Button>
                    </>
                }
            >
                You can cancel your subscription in your profile settings.
            </Modal>
        </>
    );
};
