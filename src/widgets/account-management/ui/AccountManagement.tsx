'use client';

import { useId, useState } from 'react';

import { RadioGroup, type RadioOption } from '@/shared/ui/radio';

import css from './account-management.module.scss';

// TODO: взять тарифы из usePlans (задача «API подписок, платежей и событий»).
// Цены демонстрационные: настоящие тарифы, цены и валюты приходят с backend
const PLANS: RadioOption[] = [
    { value: 'DAILY', label: '$10 per 1 Day' },
    { value: 'WEEKLY', label: '$50 per 7 Days' },
    { value: 'MONTHLY', label: '$100 per month' },
];

export const AccountManagement = (): React.JSX.Element => {
    // TODO: взять из useCurrentSubscription (задача «API подписок, платежей и событий»):
    // const hasSubscription = data.subscription !== null;
    // const canPurchase = data.canPurchase;
    // Там же добавить загрузку (скелетон), ошибку (сообщение и Retry без кнопок оплаты)
    // и отдельное состояние для пустого каталога
    const hasSubscription = false;
    const canPurchase = true;

    // Что выбрал пользователь. Это состояние экрана, а не данные с сервера,
    // поэтому useState, а не Redux
    const [selectedType, setSelectedType] = useState('PERSONAL');
    // null: пользователь ещё не выбирал тариф
    const [selectedPlanId, setSelectedPlanId] = useState<string | null>(null);

    // Если подписка есть, аккаунт Business по данным сервера, а не по выбору.
    // Не храним это в useState: после оплаты или отмены данные придут заново,
    // и экран переключится сам
    const accountType = hasSubscription ? 'BUSINESS' : selectedType;

    // Тарифы видны, только если выбран Business и сервер разрешает покупку.
    // При действующей подписке покупка запрещена: двух подписок сразу быть не может
    const showPlans = accountType === 'BUSINESS' && canPurchase;

    // Выбранный тариф, если он есть в каталоге, иначе первый.
    // Так исчезнувший из каталога тариф не останется выбранным,
    // в том числе после возврата с неуспешной оплаты
    const selectedPlan = PLANS.find(plan => plan.value === selectedPlanId) ?? PLANS[0];

    // Personal нельзя выбрать, пока подписка действует
    const accountTypes: RadioOption[] = [
        { value: 'PERSONAL', label: 'Personal', disabled: hasSubscription },
        { value: 'BUSINESS', label: 'Business' },
    ];

    // id заголовков: по ним скринридер называет группы радиокнопок
    const typeTitleId = useId();
    const plansTitleId = useId();

    return (
        <div className={css.root}>
            {/* TODO: CurrentSubscription, задача «Текущая подписка и отмена» */}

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
                        <RadioGroup
                            options={PLANS}
                            value={selectedPlan.value}
                            onChange={setSelectedPlanId}
                            name="subscriptionPlan"
                            labelledBy={plansTitleId}
                        />
                    </div>

                    {/* TODO: PaymentButtons с выбранным тарифом и способами оплаты с backend,
                        задача «Платёжный интерфейс и интеграция с Billing API» */}
                </section>
            )}

            {/* TODO: PaymentResult, задача «Платёжный интерфейс и интеграция с Billing API».
                Стоит вне блока Business: окно должно открыться при любом выбранном типе */}
        </div>
    );
};
