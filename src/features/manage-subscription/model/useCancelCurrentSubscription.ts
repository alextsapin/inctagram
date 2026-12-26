'use client';

import { useIsMutating, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';

import { profileQueryKeys } from '@/entities/profile';
import { currentUserQueryKey, useSession, type Me } from '@/entities/session';
import { subscriptionQueryKeys, useCancelSubscription } from '@/entities/subscription';

type Cancellation = {
    mutate: () => void;
    reset: () => void;
    isPending: boolean;
    isError: boolean;
};

export const useCancelCurrentSubscription = (): Cancellation => {
    const client = useQueryClient();
    const router = useRouter();
    const userId = useSession().user?.userId;
    const mutationKey = [...subscriptionQueryKeys.current(), 'cancel', userId];
    const isPending = useIsMutating({ mutationKey }) > 0;
    const currentUser = (): Me | undefined =>
        client.getQueryData<Me>(currentUserQueryKey);
    const mutation = useCancelSubscription({
        mutationKey,
        onSuccess: async session => {
            const user = currentUser();

            if (!user || user.userId !== userId) return;

            const keys = [
                currentUserQueryKey,
                profileQueryKeys.own(),
                profileQueryKeys.detail(user.username),
            ];
            const stop = (): void => {
                keys.forEach(queryKey => client.cancelQueries({ queryKey }));
            };

            session.addEventListener('abort', stop, { once: true });
            try {
                await Promise.all(
                    keys.map(queryKey => client.invalidateQueries({ queryKey })),
                );
                if (!session.aborted && currentUser()?.userId === userId)
                    router.refresh();
            } finally {
                session.removeEventListener('abort', stop);
            }
        },
    });

    return {
        isPending,
        isError: mutation.isError,
        reset: mutation.reset,
        mutate: () => {
            // Кеш мутаций обновляется синхронно, в том числе до следующего рендера.
            if (
                !userId ||
                currentUser()?.userId !== userId ||
                client.isMutating({ mutationKey })
            )
                return;

            mutation.mutate();
        },
    };
};
