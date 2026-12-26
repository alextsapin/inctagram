'use client';

import { useState } from 'react';

import type { Plan } from '@/entities/subscription';
import { PaymentButtons, PaymentResult } from '@/features/manage-subscription';

const plan: Plan = {
    id: 2,
    name: 'Plus',
    expTime: 'P1M',
    price: 50,
};

const PaymentPage = (): React.JSX.Element => {
    const [preferredMethod, setPreferredMethod] = useState<number>();

    return (
        <>
            <h1>Payment test fixture</h1>
            <PaymentButtons eligible plan={plan} preferredMethod={preferredMethod} />
            <PaymentResult
                onBack={(planId, methodId) => {
                    if (planId === plan.id) setPreferredMethod(methodId);
                }}
            />
        </>
    );
};

export default PaymentPage;
