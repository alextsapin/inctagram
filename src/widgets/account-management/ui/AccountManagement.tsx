'use client';

import { useId, useState } from 'react';

import { useSession } from '@/entities/session';
import { usePlans, useCurrentSubscription, type Plan } from '@/entities/subscription';
import {
    CurrentSubscription,
    PaymentButtons,
    PaymentResult,
} from '@/features/manage-subscription';
import { formatCurrency } from '@/shared/lib';
import { Button } from '@/shared/ui/button';
import { RadioGroup } from '@/shared/ui/radio';
import { Skeleton } from '@/shared/ui/skeleton';

import css from './account-management.module.scss';

// Размеры скелетона: заголовок «Account type:» и рамка с двумя вариантами.
// Высота рамки: два варианта по 36px, между ними 12px, отступы 10px и граница 2px
const TITLE_SKELETON_WIDTH = 110;
const TITLE_SKELETON_HEIGHT = 24;
const BOX_SKELETON_HEIGHT = 96;

const getPlanLabel = (plan: Plan): string =>
    `${plan.name} · ${formatCurrency(plan.price, plan.currency)} per ${
        plan.durationDays
    } ${plan.durationDays === 1 ? 'Day' : 'Days'}`;

export const AccountManagement = (): React.JSX.Element => {
    // Данные с сервера: текущая подписка с флагом canPurchase и каталог тарифов
    const { user } = useSession();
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

    // Повторить запросы после ошибки. Пока они идут, снова виден скелетон
    const handleRetry = (): void => {
        subscriptionQuery.refetch();
        plansQuery.refetch();
    };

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
                    <Button variant="outlined" onClick={handleRetry}>
                        Retry
                    </Button>
                </div>
            );
        }

        const account = subscriptionQuery.data;
        const { subscription, canPurchase } =
            account && account.userId === user?.userId ? account : {};
        const plans = plansQuery.data.items;

        // Если подписка есть, аккаунт Business по данным сервера, а не по выбору.
        // Не храним это в useState: после оплаты, отмены или окончания подписки
        // данные придут заново, и экран переключится сам
        const hasSubscription = Boolean(subscription);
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
                {/* Подписка уже загружена выше: компонент не запрашивает её повторно */}
                {subscription && (
                    <CurrentSubscription
                        subscription={subscription}
                        plan={plans.find(plan => plan.id === subscription.planId)}
                    />
                )}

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

                        {!canPurchase && (
                            <p role="status">
                                Purchase unavailable. Check your subscription details.
                            </p>
                        )}
                        {subscriptionQuery.isError && (
                            <Button onClick={() => subscriptionQuery.refetch()}>
                                Retry
                            </Button>
                        )}
                        {selectedPlan && (
                            <PaymentButtons
                                key={JSON.stringify(selectedPlan)}
                                canPurchase={
                                    canPurchase === true && !subscriptionQuery.isError
                                }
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
            {renderContent()}
            <PaymentResult onBack={handleBackToPayment} />
        </div>
    );
};
