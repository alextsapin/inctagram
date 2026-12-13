'use client';

import { useState } from 'react';

import { Table, type TableColumn } from '@/shared/ui/table';

type User = {
    id: number;
    "Date of Payment": string;
    "End date of subscription": string;
    "Price": string;
    "Subscription Type": string;
    "Payment Type": string;
};

type TableMode = 'data' | 'loading' | 'empty';

const users: User[] = [
    {
        id: 1,
        "Date of Payment": "12.12.2022",
    "End date of subscription": "12.12.2022",
    "Price": "$10",
    "Subscription Type": "1 day",
    "Payment Type": "Stripe"
    },
    {
        id: 2,
       "Date of Payment": "12.12.2022",
    "End date of subscription": "12.12.2022",
    "Price": "$50",
    "Subscription Type": "7 days",
    "Payment Type": "Stripe"
    },
    {
        id: 3,
       "Date of Payment": "12.12.2022",
    "End date of subscription": "12.12.2022",
    "Price": "$100",
    "Subscription Type": "1 month",
    "Payment Type": "Paypal"
    },
];

const columns: TableColumn<User>[] = [
    {
        key: "Date of Payment",
        title: "Date of Payment",
        render: user => user["Date of Payment"],
        align: 'left',
    },
    {
        key: "End date of subscription",
        title: "End date of subscription",
        render: user => user["End date of subscription"],
        align: 'left',
    },
    {
        key: "Price",
        title: "Price",
        render: user => user["Price"],
        align: 'center',
    },
    {
        key: "Subscription Type",
        title: "Subscription Type",
        render: user => user["Subscription Type"],
        align: 'left',
    },
    {
        key: "Payment Type",
        title: "Payment Type",
        render: user => user["Payment Type"],
        align: 'left',
    },
];

export default function TablePreview(): React.JSX.Element {
    // Текущее состояние временного примера:
    // данные, загрузка или пустой список.
    const [mode, setMode] = useState<TableMode>('data');

    // Во время загрузки и в пустом состоянии
    // передаём пустой массив строк.
    const rows = mode === 'data' ? users : [];

    return (
        <main>
            <div>
                <button
                    type="button"
                    onClick={() => setMode('data')}
                >
                    Data
                </button>

                <button
                    type="button"
                    onClick={() => setMode('loading')}
                >
                    Loading
                </button>

                <button
                    type="button"
                    onClick={() => setMode('empty')}
                >
                    Empty
                </button>
            </div>

            <Table
                columns={columns}
                rows={rows}
                getRowKey={user => user.id}
                isLoading={mode === 'loading'}
                emptyText="Users not found"
            />
        </main>
    );
}