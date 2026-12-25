'use client';

import { useEffect, useState } from 'react';

import { isAxiosError } from 'axios';

import { useSession, type Me } from '@/entities/session';
import { useCurrentSubscription } from '@/entities/subscription';
import { instance } from '@/shared/api';
import { Button } from '@/shared/ui/button';
import { Confirmation } from '@/shared/ui/confirmation';

import css from './account-management.module.scss';

export const LocalSubscriptionCheck = ({
    user,
    eligible,
}: {
    user: Me;
    eligible: boolean;
}): React.JSX.Element | null => {
    const [target, setTarget] = useState('');
    const [busy, setBusy] = useState(false);
    const [confirming, setConfirming] = useState(false);
    const [message, setMessage] = useState('');
    const session = useSession();
    const subscription = useCurrentSubscription();

    useEffect(() => {
        const url = new URL(window.location.href);

        if (url.origin === 'http://localhost:3000')
            setTarget(url.searchParams.get('debugReset') ?? '');
    }, []);

    if (!target) return null;

    const reset = async (): Promise<void> => {
        if (busy || target !== user.username || eligible) return;
        setConfirming(false);
        setBusy(true);
        setMessage('');
        try {
            const { data } = await session.refetch({ throwOnError: true });

            if (
                !data?.userId ||
                data.userId !== user.userId ||
                data.username !== target
            ) {
                setMessage('Account changed. Reset skipped.');

                return;
            }
            await instance.patch('/api/v1/profile/debug/reset-account-type', null, {
                params: { id: data.userId },
            });
            const results = await Promise.all([
                session.refetch(),
                subscription.refetch(),
            ]);

            setMessage(
                results.some(result => result.isError)
                    ? 'Reset accepted. Reload to verify the subscription.'
                    : 'Reset accepted. Account and subscription refreshed.',
            );
        } catch (error) {
            const status = isAxiosError(error) && error.response?.status;

            setMessage(status ? `Request failed (HTTP ${status}).` : 'Request failed.');
        } finally {
            setBusy(false);
        }
    };

    return (
        <section className={css.box}>
            <p>
                Signed in as @{user.username} · {user.accountType}
            </p>
            {target !== user.username && <p>Different account. Reset disabled.</p>}
            {target === user.username && eligible && (
                <p>Subscription check passed. Select Business to see plans.</p>
            )}
            {target === user.username && !eligible && subscription.isSuccess && (
                <>
                    <Button
                        variant="outlined"
                        disabled={busy}
                        onClick={() => setConfirming(true)}
                    >
                        Reset to Personal
                    </Button>
                    <Confirmation
                        open={confirming}
                        title="Reset test account?"
                        text={`Reset @${user.username} to Personal on the server?`}
                        confirmText="Reset"
                        cancelText="Cancel"
                        onConfirm={reset}
                        onClose={() => setConfirming(false)}
                    />
                </>
            )}
            {message && <p role="status">{message}</p>}
        </section>
    );
};
