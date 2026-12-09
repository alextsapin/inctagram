'use client';

import { useEffect, useState } from 'react';

import { isAxiosError } from 'axios';
import { useRouter } from 'next/navigation';

import { useCurrentUser } from '@/entities/session';
import { Alert } from '@/shared/ui/alert';
import { Spinner } from '@/shared/ui/spinner';
import { Tabs, type TabOption } from '@/shared/ui/tabs';
import { AccountManagement } from '@/widgets/account-management';
import { EditProfile } from '@/widgets/edit-profile';
import { Sidebar } from '@/widgets/sidebar';

import css from './profile-settings.module.scss';

const SETTINGS_TABS: TabOption[] = [
    { value: 'info', label: 'General information' },
    { value: 'devices', label: 'Devices' },
    { value: 'account', label: 'Account Management' },
    { value: 'payments', label: 'My payments' },
];

type ProfileSettingsProps = {
    part?: string;
};
const UNAUTHORIZED = 401;

export const ProfileSettings = ({
    part,
}: ProfileSettingsProps): React.JSX.Element | null => {
    const router = useRouter();

    const {
        data: user,
        isPending: isUserLoading,
        isError: isErrorUser,
        error: errorUser,
    } = useCurrentUser();

    // Отделяем отсутствие авторизации (401) от остальных ошибок сервера
    // и сетевых ошибок. Они не должны приводить к редиректу на страницу входа.
    const isUnauthorized =
        isAxiosError(errorUser) && errorUser.response?.status === UNAUTHORIZED;

    // При временной ошибке используем ранее полученные данные пользователя.
    const isInitialUserError = !user && isErrorUser && !isUnauthorized;

    // Пользователь считается гостем, если запрос завершился без пользователя
    // либо сервер явно сообщил об отсутствии авторизации (401).
    const isGuest = !isUserLoading && (isUnauthorized || (!user && !isInitialUserError));

    // Перенаправляем гостя на страницу входа.
    // Остальные состояния запроса здесь не обрабатываем.
    useEffect(() => {
        if (isGuest) {
            router.replace('/sign-in');
        }
    }, [isGuest, router]);

    const [activeTab, setActiveTab] = useState<string>(() => {
        const isValidTab = SETTINGS_TABS.some(tab => tab.value === part);

        return isValidTab && part ? part : 'info';
    });

    // Синхронизируем активную вкладку, если параметр part изменился извне.
    useEffect(() => {
        const isValidTab = SETTINGS_TABS.some(tab => tab.value === part);

        setActiveTab(isValidTab && part ? part : 'info');
    }, [part]);

    // Обновляем активную вкладку и URL без перезагрузки страницы.
    const handleTabChange = (value: string): void => {
        setActiveTab(value);

        const params = new URLSearchParams(window.location.search);

        params.set('part', value);

        window.history.replaceState(
            null,
            '',
            `${window.location.pathname}?${params.toString()}`,
        );
    };

    // Пока проверяется авторизация, показываем индикатор загрузки.
    if (isUserLoading) {
        return (
            <div className={css.layout}>
                <Sidebar />

                <main className={css.settings}>
                    <h1 className={css.title}>Profile Settings</h1>
                    <div className={css['spinner-container']}>
                        <Spinner size={70} />
                    </div>
                </main>
            </div>
        );
    }
    // Не отображаем настройки гостю во время редиректа.
    if (isGuest) {
        return null;
    }

    // Обрабатываем ошибки получения текущего пользователя.
    if (isInitialUserError) {
        return (
            <Alert
                open
                onClose={() => router.replace('/')}
                type="error"
                message={errorUser?.message || 'Failed to load user'}
            />
        );
    }

    return (
        <div className={css.layout}>
            <Sidebar />

            <main className={css.settings}>
                <h1 className={css.title}>Profile Settings</h1>

                <Tabs
                    options={SETTINGS_TABS}
                    value={activeTab}
                    onChange={handleTabChange}
                    fullWidth
                    aria-label="Profile settings tabs"
                >
                    {activeTab === 'info' && user && <EditProfile />}
                    {activeTab === 'account' && <AccountManagement />}
                    {/* остальные вкладки */}
                </Tabs>
            </main>
        </div>
    );
};
