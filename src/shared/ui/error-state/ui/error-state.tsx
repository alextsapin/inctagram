import { Button } from '@/shared/ui/button';

import css from './error-state.module.scss';

type ErrorStateProps = {
    title: string;
    description: string;
    onRetry: () => void;
    isLoading?: boolean;
    supportUrl?: string;
};

export const ErrorState = ({
    title,
    description,
    onRetry,
    isLoading = false,
    supportUrl,
}: ErrorStateProps): React.JSX.Element => {
    return (
        <div className={css['error-container']}>
            <div className={css['error-icon']}>
                <svg
                    width="48"
                    height="48"
                    viewBox="0 0 24 24"
                    fill="none"
                    xmlns="http://www.w3.org/2000/svg"
                    aria-hidden="true"
                >
                    <path
                        d="M12 3L22 20H2L12 3Z"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        strokeLinejoin="round"
                    />
                    <path
                        d="M12 9V13"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        strokeLinecap="round"
                    />
                    <circle cx="12" cy="16.5" r="0.75" fill="currentColor" />
                </svg>
            </div>

            <h3 className={css['error-title']}>{title}</h3>

            <p className={css['error-description']}>{description}</p>

            <div className={css['error-actions']}>
                <Button type="button" onClick={onRetry} disabled={isLoading}>
                    {isLoading ? 'Loading...' : 'Retry'}
                </Button>

                {supportUrl && (
                    <a
                        href={supportUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={css['support-link']}
                    >
                        Support
                    </a>
                )}
            </div>
        </div>
    );
};
