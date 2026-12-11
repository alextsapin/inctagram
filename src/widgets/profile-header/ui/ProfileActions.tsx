import type { ReactNode } from 'react';

import Link from 'next/link';

import { Button } from '@/shared/ui/button';
import { Skeleton } from '@/shared/ui/skeleton';

import css from './profile-actions.module.scss';

const SETTINGS_LABEL = 'Profile Settings';
const ACTION_RADIUS = 2;

export type ProfileActionsVariant = 'owner' | 'visitor';

type ProfileActionsProps = {
    variant: ProfileActionsVariant;
    loading?: boolean;
    onFollow?: () => void;
    onSendMessage?: () => void;
};

// The hidden control gives the placeholder the same intrinsic size as the real action.
const ActionPlaceholder = ({ children }: { children: ReactNode }): React.JSX.Element => (
    <div className={css.placeholder} aria-hidden="true">
        {children}
        <Skeleton height="100%" borderRadius={ACTION_RADIUS} />
    </div>
);

export const ProfileActions = ({
    variant,
    loading = false,
    onFollow,
    onSendMessage,
}: ProfileActionsProps): React.JSX.Element => {
    if (variant === 'owner') {
        return loading ? (
            <ActionPlaceholder>
                <span className={css['settings-link']}>{SETTINGS_LABEL}</span>
            </ActionPlaceholder>
        ) : (
            <Link href="/profile/settings" className={css['settings-link']}>
                {SETTINGS_LABEL}
            </Link>
        );
    }

    const follow = (
        <Button disabled={loading} onClick={onFollow}>
            Follow
        </Button>
    );
    const sendMessage = (
        <Button disabled={loading} variant="secondary" onClick={onSendMessage}>
            Send Message
        </Button>
    );

    return loading ? (
        <>
            <ActionPlaceholder>{follow}</ActionPlaceholder>
            <ActionPlaceholder>{sendMessage}</ActionPlaceholder>
        </>
    ) : (
        <>
            {follow}
            {sendMessage}
        </>
    );
};
