'use client';

import { useEffect } from 'react';

import { useLinkStatus } from 'next/link';

import { Spinner } from '@/shared/ui/spinner';

const SPINNER_SIZE = 16;

type Props = {
    className: string;
    show: boolean;
    onPendingChange: (pending: boolean) => void;
};

// useLinkStatus is scoped to its Link. AppLayout shares the resulting state
// across both navigation variants and the profile skeleton in Main.
export const LinkPendingSpinner = ({
    className,
    show,
    onPendingChange,
}: Props): React.JSX.Element | null => {
    const { pending } = useLinkStatus();

    useEffect(() => {
        if (!pending) return;

        onPendingChange(true);

        return () => onPendingChange(false);
    }, [pending, onPendingChange]);

    if (!show) return null;

    return (
        <span className={className}>
            <Spinner size={SPINNER_SIZE} color="accent" />
        </span>
    );
};
