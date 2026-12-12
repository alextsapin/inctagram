'use client';

import { useState } from 'react';

import type { Plan } from '@/entities/subscription';
import { PaymentButtons, PaymentResult } from '@/features/manage-subscription';

const plan: Plan = {
    id: 'weekly',
    subscriptionType: 'WEEKLY',
    durationDays: 7,
    price: 50,
    currency: 'USD',
};

const PaymentPage = (): React.JSX.Element => {
    const [preferredMethod, setPreferredMethod] = useState<string>();

    return (
        <>
            <h1>Payment test fixture</h1>
            <PaymentButtons plan={plan} preferredMethod={preferredMethod} />
            <PaymentResult
                onBack={(planId, methodId) => {
                    if (planId === plan.id) setPreferredMethod(methodId);
                }}
            />
        </>
    );
};

export default PaymentPage;
