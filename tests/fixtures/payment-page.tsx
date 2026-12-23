'use client';

import { useState } from 'react';

import type { Plan } from '@/entities/subscription';
import { PaymentButtons, PaymentResult } from '@/features/manage-subscription';

const plan: Plan = {
    id: 2,
    name: 'Weekly',
    durationDays: 7,
    price: 50,
    currency: 'USD',
};

const PaymentPage = (): React.JSX.Element => {
    const [preferredMethod, setPreferredMethod] = useState<number>();

    return (
        <>
            <h1>Payment test fixture</h1>
            <PaymentButtons canPurchase plan={plan} preferredMethod={preferredMethod} />
            <PaymentResult
                onBack={(planId, methodId) => {
                    if (planId === plan.id) setPreferredMethod(methodId);
                }}
            />
        </>
    );
};

export default PaymentPage;
