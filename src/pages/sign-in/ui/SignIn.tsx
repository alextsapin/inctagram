'use client';

import { Oauth } from '@/features/oauth';
import { SignInForm } from '@/features/sign-in';
import css from '@/shared/styles/auth-card.module.scss';

export const SignIn = (): React.JSX.Element => {
    return (
        <div className={css.wrapper}>
            <h1 className={css.title}>Sign In</h1>
            <Oauth />
            <SignInForm />
        </div>
    );
};
