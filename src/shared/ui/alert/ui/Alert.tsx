'use client';

import { Container } from '../../container';
import { CloseIcon } from '../../icons/CloseIcon';

import styles from './alert.module.scss';

type AlertType = 'success' | 'error';

// Слово перед текстом, как в макете: «Error!» у ошибки, «Success!» у успеха
const LABELS: Record<AlertType, string> = {
    error: 'Error!',
    success: 'Success!',
};

type AlertProps = {
    position?: 'fixed' | 'inline';
    open: boolean;
    onClose: () => void;
    type?: AlertType;
    message: string;
};

export const Alert = ({
    position = 'fixed',
    open,
    onClose,
    type = 'error',
    message,
}: AlertProps): React.JSX.Element | null => {
    if (!open) return null;

    const alert = (
        <div
            className={`${styles.alert} ${styles[type]} ${styles[position]}`}
            role="alert"
        >
            <strong className={styles.label}>{LABELS[type]}</strong>
            <span className={styles.message}>{message}</span>

            <button
                className={styles['close-button']}
                type="button"
                aria-label="Dismiss alert"
                onClick={onClose}
            >
                <CloseIcon />
            </button>
        </div>
    );

    if (position === 'inline') return alert;

    return (
        <Container className={styles.position} mobilePadding={false}>
            {alert}
        </Container>
    );
};
