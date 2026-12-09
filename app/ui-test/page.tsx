'use client';

import { useState } from 'react';

import { RadioGroup, type RadioOption } from '@/shared/ui/radio';

const accountOptions: RadioOption[] = [
    { value: 'personal', label: 'Personal' },
    { value: 'business', label: 'Business' },
    { value: 'disabled', label: 'Disabled option', disabled: true },
];

const planOptions: RadioOption[] = [
    { value: 'daily', label: '$10 per 1 Day' },
    { value: 'weekly', label: '$50 per 7 Days' },
    { value: 'monthly', label: '$100 per month' },
];

const UiTestPage = (): React.JSX.Element => {
    const [account, setAccount] = useState('business');
    const [plan, setPlan] = useState('monthly');

    return (
        <main
            style={{
                width: '100%',
                maxWidth: '640px',
                margin: '32px auto',
                padding: '24px',
                display: 'flex',
                flexDirection: 'column',
                gap: '24px',
            }}
        >
            <h1 style={{ marginTop: 0, textAlign: 'left' }}>RadioGroup — UI test</h1>
            <p>
                Press Tab to focus a group, then use the arrow keys to change the
                selection. Hover or hold the mouse button to test the other states.
            </p>
            <section style={{ display: 'grid', gap: '12px' }}>
                <h2 id="test-account-title">Account type — page background</h2>
                <div style={{ padding: '16px' }}>
                    <RadioGroup
                        options={accountOptions}
                        value={account}
                        onChange={setAccount}
                        name="ui-test-account"
                        labelledBy="test-account-title"
                    />
                </div>
                <p>Selected: {account}</p>
            </section>
            <section style={{ display: 'grid', gap: '12px' }}>
                <h2 id="test-plan-title">Subscription plan — panel background</h2>
                <div
                    style={{
                        backgroundColor: '#151b23',
                        border: '1px solid #3d444d',
                        borderRadius: '4px',
                        padding: '16px',
                    }}
                >
                    <RadioGroup
                        options={planOptions}
                        value={plan}
                        onChange={setPlan}
                        name="ui-test-plan"
                        labelledBy="test-plan-title"
                    />
                </div>
                <p>Selected: {plan}</p>
            </section>
        </main>
    );
};

export default UiTestPage;
