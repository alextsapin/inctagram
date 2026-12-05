'use client';

import { useEffect } from 'react';

import { useLinkStatus } from 'next/link';

import { Spinner } from '@/shared/ui/spinner';

import css from './sidebar.module.scss';

const SPINNER_SIZE = 16;

type Props = {
    onPendingChange: (pending: boolean) => void; // сообщает сайдбару, идёт ли переход
};

// Спиннер справа от пункта меню, пока идёт переход по ссылке.
// Профиль собирается на сервере, и до его ответа на экране остаётся старая страница.
// useLinkStatus работает только внутри <Link>, а скелетон профиля нужен на месте
// контента. Поэтому о переходе сообщаем сайдбару, и он показывает скелетон
export const LinkPendingSpinner = ({
    onPendingChange,
}: Props): React.JSX.Element | null => {
    const { pending } = useLinkStatus();

    useEffect(() => {
        onPendingChange(pending);
    }, [pending, onPendingChange]);

    if (!pending) return null;

    return (
        <span className={`${css['link-pending']} ${css['appear-delayed']}`}>
            <Spinner size={SPINNER_SIZE} color="accent" />
        </span>
    );
};
