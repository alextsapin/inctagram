'use client';

import { useId, useState } from 'react';

import { useSession } from '@/entities/session';
import { usePlans, useCurrentSubscription, type Plan } from '@/entities/subscription';
import {
    CurrentSubscription,
    purchaseAllowed,
    PaymentButtons,
    PaymentResult,
} from '@/features/manage-subscription';
import { formatCurrency } from '@/shared/lib';
import { Button } from '@/shared/ui/button';
import { RadioGroup } from '@/shared/ui/radio';
import { Skeleton } from '@/shared/ui/skeleton';

import css from './account-management.module.scss';
import { LocalSubscriptionCheck } from './LocalSubscriptionCheck';

// Размеры скелетона: заголовок «Account type:» и рамка с двумя вариантами.
// Высота рамки: два варианта по 36px, между ними 12px, отступы 10px и граница 2px
const TITLE_SKELETON_WIDTH = 110;
const TITLE_SKELETON_HEIGHT = 24;
const BOX_SKELETON_HEIGHT = 96;

const periods: Record<Plan['expTime'], string> = {
    PT5M: '5 minutes',
    P1M: 'month',
    P3M: '3 months',
    P1Y: 'year',
};
const getPlanLabel = (plan: Plan): string =>
    `${plan.name} · ${formatCurrency(plan.price, 'USD')} per ${periods[plan.expTime]}`;

export const AccountManagement = (): React.JSX.Element => {
    const { user, status } = useSession();
    const subscriptionQuery = useCurrentSubscription();
    const plansQuery = usePlans();

    // Что выбрал пользователь. Это состояние экрана, а не данные с сервера,
    // поэтому useState, а не Redux
    const [selectedType, setSelectedType] = useState('PERSONAL');
    // null: пользователь ещё не выбирал тариф
    const [selectedPlanId, setSelectedPlanId] = useState<number | null>(null);
    const [preferredMethod, setPreferredMethod] = useState<number>();

    // id заголовков: по ним скринридер называет группы радиокнопок
    const typeTitleId = useId();
    const plansTitleId = useId();

    const subscription = subscriptionQuery.data;
    const eligible =
        status === 'authenticated' &&
        !subscriptionQuery.isError &&
        purchaseAllowed(user, subscription);
    const hasSubscription = user?.accountType === 'business';
    const handleBackToPayment = (planId: number, methodId: number): void => {
        setSelectedType('BUSINESS');
        setSelectedPlanId(planId);
        setPreferredMethod(methodId);
    };

    // Содержимое вкладки: загрузка, ошибка или выбор типа аккаунта и тарифа.
    // Вынесено в функцию, чтобы окно результата оплаты стояло вне этих состояний
    // и было видно, даже пока данные грузятся или не загрузились
    const renderContent = (): React.JSX.Element => {
        // Загрузка: скелетон в форме блока Account type
        if (plansQuery.isPending) {
            return (
                <div
                    className={css.section}
                    role="status"
                    aria-label="Loading subscription options"
                >
                    <Skeleton
                        width={TITLE_SKELETON_WIDTH}
                        height={TITLE_SKELETON_HEIGHT}
                    />
                    <Skeleton height={BOX_SKELETON_HEIGHT} />
                </div>
            );
        }

        // Ошибка: сообщение и Retry, без выбора тарифа и кнопок оплаты.
        if (plansQuery.isError) {
            return (
                <div className={css.error} role="alert">
                    <p className={css['error-text']}>
                        Could not load subscription options
                    </p>
                    <Button variant="outlined" onClick={() => plansQuery.refetch()}>
                        Retry
                    </Button>
                </div>
            );
        }

        const plans = plansQuery.data.items;
        const accountType = hasSubscription ? 'BUSINESS' : selectedType;

        const showPlans = accountType === 'BUSINESS' && !hasSubscription;

        // Выбранный тариф, если он ещё есть в каталоге, иначе первый тариф каталога.
        // Так исчезнувший тариф не останется выбранным, в том числе после возврата
        // с неуспешной оплаты. Если каталог пуст, ничего не выбрано (undefined).
        // Тип пишем явно: без него TypeScript считает, что plans[0] есть всегда
        const selectedPlan: Plan | undefined =
            plans.find(plan => plan.id === selectedPlanId) ?? plans[0];

        const planOptions = plans.map(plan => ({
            value: String(plan.id),
            label: getPlanLabel(plan),
        }));

        // Personal нельзя выбрать, пока подписка действует
        const accountTypes = [
            { value: 'PERSONAL', label: 'Personal', disabled: hasSubscription },
            { value: 'BUSINESS', label: 'Business' },
        ];

        return (
            <>
                <section className={css.section}>
                    <h2 id={typeTitleId} className={css.title}>
                        Account type:
                    </h2>
                    <div className={css.box}>
                        <RadioGroup
                            options={accountTypes}
                            value={accountType}
                            onChange={setSelectedType}
                            name="accountType"
                            labelledBy={typeTitleId}
                        />
                    </div>
                </section>

                {showPlans && (
                    <section className={css.section}>
                        <h2 id={plansTitleId} className={css.title}>
                            Your subscription costs:
                        </h2>
                        <div className={css.box}>
                            {/* Каталог пуст, тарифа нет: вместо радиокнопок сообщение */}
                            {selectedPlan ? (
                                <RadioGroup
                                    options={planOptions}
                                    value={String(selectedPlan.id)}
                                    onChange={value => {
                                        const current = plans.find(
                                            plan => String(plan.id) === value,
                                        );

                                        if (current) setSelectedPlanId(current.id);
                                    }}
                                    name="subscriptionPlan"
                                    labelledBy={plansTitleId}
                                />
                            ) : (
                                <p className={css.empty}>
                                    No subscription plans available
                                </p>
                            )}
                        </div>

                        {!eligible && (
                            <p role="status">
                                Purchase unavailable. Check your subscription details.
                            </p>
                        )}
                        {selectedPlan && (
                            <PaymentButtons
                                key={JSON.stringify(selectedPlan)}
                                eligible={eligible}
                                plan={selectedPlan}
                                preferredMethod={preferredMethod}
                            />
                        )}
                    </section>
                )}
            </>
        );
    };

    return (
        <div className={css.root}>
            {process.env.NODE_ENV === 'development' && status === 'authenticated' && (
                <LocalSubscriptionCheck user={user} eligible={eligible} />
            )}
            {subscriptionQuery.isPending && <Skeleton height={BOX_SKELETON_HEIGHT} />}
            {subscriptionQuery.isError && (
                <div role="alert">
                    Could not load subscription.{' '}
                    <Button onClick={() => subscriptionQuery.refetch()}>Retry</Button>
                </div>
            )}
            {subscription &&
                (hasSubscription ||
                    subscription.autoRenew ||
                    subscription.businessUntil) && (
                    <CurrentSubscription
                        subscription={subscription}
                        allowDisable={
                            !subscriptionQuery.isError &&
                            status === 'authenticated' &&
                            hasSubscription &&
                            !!subscription.businessUntil &&
                            user?.businessUntil === subscription.businessUntil &&
                            Date.parse(subscription.businessUntil) > Date.now()
                        }
                    />
                )}
            {renderContent()}
            <PaymentResult onBack={handleBackToPayment} />
        </div>
    );
};
