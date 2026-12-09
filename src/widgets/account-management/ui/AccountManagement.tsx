'use client';

import { useId, useState } from 'react';

import { RadioGroup, type RadioOption } from '@/shared/ui/radio';

import css from './account-management.module.scss';

// TODO: взять тарифы SUBSCRIPTION_PLANS из entities/subscription,
// когда в develop появится задача «API подписок и платежей»
const PLANS: RadioOption[] = [
    { value: 'DAILY', label: '$10 per 1 Day' },
    { value: 'WEEKLY', label: '$50 per 7 Days' },
    { value: 'MONTHLY', label: '$100 per month' },
];

export const AccountManagement = (): React.JSX.Element => {
    // TODO: взять из useCurrentSubscriptions (задача «API подписок и платежей»):
    // const hasSubscription = data.items.length > 0;
    // Там же добавить загрузку (скелетон) и ошибку (сообщение и Retry без кнопок оплаты)
    const hasSubscription = false;

    // Что выбрал пользователь. Это состояние экрана, а не данные с сервера,
    // поэтому useState, а не Redux
    const [selectedType, setSelectedType] = useState('PERSONAL');
    const [selectedPlan, setSelectedPlan] = useState('DAILY');

    // Если подписка уже есть, аккаунт всегда Business. Не храним это в useState:
    // после оплаты подписки придут заново, и экран переключится сам
    const isBusiness = hasSubscription || selectedType === 'BUSINESS';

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
            {/* TODO: блок Current Subscription, задача «Текущая подписка и автопродление» */}

            <section className={css.section}>
                <h2 id={typeTitleId} className={css.title}>
                    Account type:
                </h2>
                <div className={css.box}>
                    <RadioGroup
                        options={accountTypes}
                        value={isBusiness ? 'BUSINESS' : 'PERSONAL'}
                        onChange={setSelectedType}
                        name="accountType"
                        labelledBy={typeTitleId}
                    />
                </div>
            </section>

            {isBusiness && (
                <section className={css.section}>
                    <h2 id={plansTitleId} className={css.title}>
                        {hasSubscription
                            ? 'Change your subscription:'
                            : 'Your subscription costs:'}
                    </h2>
                    <div className={css.box}>
                        <RadioGroup
                            options={PLANS}
                            value={selectedPlan}
                            onChange={setSelectedPlan}
                            name="subscriptionPlan"
                            labelledBy={plansTitleId}
                        />
                    </div>

                    {/* TODO: кнопки оплаты PayPal и Stripe, задача «Оплата и возврат с оплаты» */}
                </section>
            )}

            {/* TODO: окно результата оплаты, задача «Оплата и возврат с оплаты».
                Стоит вне блока Business: окно должно открыться при любом выбранном типе */}
        </div>
    );
};
