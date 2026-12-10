'use client';

import { useState } from 'react';

import { LinkExpired, NewPasswordForm } from '@/features/password-recovery';
import css from '@/shared/styles/auth-card.module.scss';

type NewPasswordProps = {
    code: string; // код из ссылки в письме (?code=...); пустой, если в ссылке его нет
};

export const NewPassword = ({ code }: NewPasswordProps): React.JSX.Element => {
    // Без кода задать пароль нельзя, поэтому сразу показываем экран «ссылка истекла»
    const [isLinkExpired, setIsLinkExpired] = useState(code === '');

    if (isLinkExpired) {
        return <LinkExpired />;
    }

    return (
        <div className={css.wrapper}>
            <h1 className={css.title}>Create New Password</h1>
            <NewPasswordForm code={code} onLinkExpired={() => setIsLinkExpired(true)} />
        </div>
    );
};
