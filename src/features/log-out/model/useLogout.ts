import {
    useMutation,
    useQueryClient,
    type UseMutationResult,
} from '@tanstack/react-query';
import { useRouter } from 'next/navigation';

import { saveCheckoutContext } from '@/entities/subscription';
import { setAccessToken } from '@/shared/api/';
import { clearBillingMocks } from '@/shared/api/mocks/billing';

import { logoutApi } from '../api/api';

// UseMutationResult<Успешный ответ, Тип ошибки, Аргументы функции>
type LogoutMutationResult = UseMutationResult<void, Error, void>;

export const useLogout = (): LogoutMutationResult => {
    const queryClient = useQueryClient();
    const router = useRouter();
    const clearClientSession = (): void => {
        // Инвалидируем операции биллинга этой сессии и очищаем её данные.
        saveCheckoutContext(null);
        clearBillingMocks();

        // Стираем Access Token из памяти
        setAccessToken(null);

        // Полностью чистим кеш запросов (чтобы данные юзера не остались в памяти)
        queryClient.clear();

        // replace() не даст вернуться назад кнопкой "Назад" в браузере
        router.replace('/sign-in');
    };

    return useMutation({
        mutationFn: logoutApi,
        onSuccess: () => {
            clearClientSession();
        },
        onError: error => {
            clearClientSession();
            // eslint-disable-next-line no-console
            console.error('Ошибка при выходе:', error);
        },
    });
};
