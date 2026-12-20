'use client';

import { useEffect, useState } from 'react';

import { useRouter } from 'next/navigation';

import { useSession } from '@/entities/session';
import { Alert } from '@/shared/ui/alert';
import { Spinner } from '@/shared/ui/spinner';
import { Tabs, type TabOption } from '@/shared/ui/tabs';
import { AccountManagement } from '@/widgets/account-management';
import { EditProfile } from '@/widgets/edit-profile';
import { MyPayments } from '@/widgets/my-payments';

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
export const ProfileSettings = ({
    part,
}: ProfileSettingsProps): React.JSX.Element | null => {
    const router = useRouter();

    const session = useSession();
    const { status, user } = session;
    const isGuest = status === 'guest' || status === 'unauthorized';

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
    if (status === 'pending') {
        return (
            <div className={css.settings}>
                <h1 className={css.title}>Profile Settings</h1>
                <div className={css['spinner-container']}>
                    <Spinner size={70} />
                </div>
            </div>
        );
    }
    // Не отображаем настройки гостю во время редиректа.
    if (isGuest) {
        return null;
    }

    // Обрабатываем ошибки получения текущего пользователя.
    if (status === 'api-error' && !user) {
        return (
            <Alert
                global
                open
                onClose={() => router.replace('/')}
                type="error"
                message={session.error.message || 'Failed to load user'}
            />
        );
    }

    return (
        <div className={css.settings}>
            <h1 className={css.title}>Profile Settings</h1>

            <Tabs
                options={SETTINGS_TABS}
                value={activeTab}
                onChange={handleTabChange}
                fullWidth
                aria-label="Profile settings tabs"
            >
                {activeTab === 'info' && user && <EditProfile />}
                {activeTab === 'account' && <AccountManagement key={user?.userId} />}
                {activeTab === 'payments' && <MyPayments key={user?.userId} />}
                {/* остальные вкладки */}
            </Tabs>
        </div>
    );
};
