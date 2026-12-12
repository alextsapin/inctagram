'use client';

import { useId, useState } from 'react';

import { usePlans, useCurrentSubscription, type Plan } from '@/entities/subscription';
import { Button } from '@/shared/ui/button';
import { RadioGroup } from '@/shared/ui/radio';
import { Skeleton } from '@/shared/ui/skeleton';

import css from './account-management.module.scss';

// Размеры скелетона: заголовок «Account type:» и рамка с двумя вариантами.
// Высота рамки: два варианта по 36px, между ними 12px, отступы 10px и граница 2px
const TITLE_SKELETON_WIDTH = 110;
const TITLE_SKELETON_HEIGHT = 24;
const BOX_SKELETON_HEIGHT = 96;

// Срок тарифа, как в макете: «per 1 Day», «per 7 Days», «per month».
// Число дней присылает backend, у месячного тарифа пишем «month»
const getPeriodText = (plan: Plan): string => {
    if (plan.subscriptionType === 'MONTHLY') {
        return 'per month';
    }

    return plan.durationDays === 1 ? 'per 1 Day' : `per ${plan.durationDays} Days`;
};

// Подпись тарифа, как в макете: «$10 per 1 Day».
// Цену и валюту присылает backend, Intl ставит знак валюты
const getPlanLabel = (plan: Plan): string => {
    const price = new Intl.NumberFormat('en-US', {
        style: 'currency',
        currency: plan.currency,
        // Целая цена без копеек: $10, а не $10.00
        minimumFractionDigits: 0,
    }).format(plan.price);

    return `${price} ${getPeriodText(plan)}`;
};

export const AccountManagement = (): React.JSX.Element => {
    // Данные с сервера: текущая подписка с флагом canPurchase и каталог тарифов
    const subscriptionQuery = useCurrentSubscription();
    const plansQuery = usePlans();

    // Что выбрал пользователь. Это состояние экрана, а не данные с сервера,
    // поэтому useState, а не Redux
    const [selectedType, setSelectedType] = useState('PERSONAL');
    // null: пользователь ещё не выбирал тариф
    const [selectedPlanId, setSelectedPlanId] = useState<string | null>(null);

    // id заголовков: по ним скринридер называет группы радиокнопок
    const typeTitleId = useId();
    const plansTitleId = useId();

    // Повторить запросы после ошибки. Пока они идут, снова виден скелетон
    const handleRetry = (): void => {
        subscriptionQuery.refetch();
        plansQuery.refetch();
    };

    // Содержимое вкладки: загрузка, ошибка или выбор типа аккаунта и тарифа.
    // Вынесено в функцию, чтобы окно результата оплаты стояло вне этих состояний
    // и было видно, даже пока данные грузятся или не загрузились
    const renderContent = (): React.JSX.Element => {
        // Загрузка: скелетон в форме блока Account type
        if (subscriptionQuery.isPending || plansQuery.isPending) {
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
        // Без подписки нельзя честно показать тип аккаунта, без каталога нечего выбрать
        if (subscriptionQuery.isError || plansQuery.isError) {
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

        // Здесь оба запроса успешны, поэтому data точно есть
        const { subscription, canPurchase } = subscriptionQuery.data;
        const plans = plansQuery.data.items;

        // Если подписка есть, аккаунт Business по данным сервера, а не по выбору.
        // Не храним это в useState: после оплаты, отмены или окончания подписки
        // данные придут заново, и экран переключится сам
        const hasSubscription = subscription !== null;
        const accountType = hasSubscription ? 'BUSINESS' : selectedType;

        // Тарифы видны, только если выбран Business и сервер разрешает покупку.
        // Можно ли купить, решает backend: например, при действующей подписке он запрещает
        // покупку, и вторую подписку купить нельзя
        const showPlans = accountType === 'BUSINESS' && canPurchase;

        // Выбранный тариф, если он ещё есть в каталоге, иначе первый тариф каталога.
        // Так исчезнувший тариф не останется выбранным, в том числе после возврата
        // с неуспешной оплаты. Если каталог пуст, ничего не выбрано (undefined).
        // Тип пишем явно: без него TypeScript считает, что plans[0] есть всегда
        const selectedPlan: Plan | undefined =
            plans.find(plan => plan.id === selectedPlanId) ?? plans[0];

        const planOptions = plans.map(plan => ({
            value: plan.id,
            label: getPlanLabel(plan),
        }));

        // Personal нельзя выбрать, пока подписка действует
        const accountTypes = [
            { value: 'PERSONAL', label: 'Personal', disabled: hasSubscription },
            { value: 'BUSINESS', label: 'Business' },
        ];

        return (
            <>
                {/* TODO: CurrentSubscription, задача «Текущая подписка и отмена».
                    Показывать только когда подписка есть. Пропсы: subscription (подписка
                    из useCurrentSubscription) и plan (тариф из каталога по subscription.planId,
                    может быть undefined, если тарифа уже нет). Отмену блок делает сам через
                    useCancelSubscription
                    {subscription && (
                        <CurrentSubscription
                            subscription={subscription}
                            plan={plans.find(plan => plan.id === subscription.planId)}
                        />
                    )} */}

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
                                    value={selectedPlan.id}
                                    onChange={setSelectedPlanId}
                                    name="subscriptionPlan"
                                    labelledBy={plansTitleId}
                                />
                            ) : (
                                <p className={css.empty}>
                                    No subscription plans available
                                </p>
                            )}
                        </div>

                        {/* TODO: PaymentButtons, задача «Платёжный интерфейс и интеграция с Billing API».
                            Пропсы: plan={selectedPlan} и preferredMethod, способ оплаты, который
                            вернуть после «Back to payment». Способы оплаты для тарифа и обработку
                            PENDING делает сам PaymentButtons. Показывать только когда selectedPlan
                            есть: без тарифа платить нечего */}
                    </section>
                )}
            </>
        );
    };

    return (
        <div className={css.root}>
            {renderContent()}

            {/* TODO: PaymentResult, задача «Платёжный интерфейс и интеграция с Billing API».
                Стоит вне renderContent: окно должно открыться при любом выбранном типе,
                во время загрузки и при ошибке. Проп onBack(planId, methodId) для
                «Back to payment»: включить Business (setSelectedType('BUSINESS')),
                вернуть тариф (setSelectedPlanId(planId)) и способ оплаты. Если тарифа
                уже нет в каталоге, selectedPlan сам станет первым тарифом */}
        </div>
    );
};
