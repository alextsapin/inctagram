import { ForgotPasswordForm } from '@/features/password-recovery';
import css from '@/shared/styles/auth-card.module.scss';

export const ForgotPassword = (): React.JSX.Element => {
    return (
        <div className={css.wrapper}>
            <h1 className={css.title}>Forgot Password</h1>
            <ForgotPasswordForm />
        </div>
    );
};
