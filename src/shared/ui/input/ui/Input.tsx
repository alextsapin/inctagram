'use client';

import { useState } from 'react';

import css from './input.module.scss';

const ICON_SIZE = 24;

type InputProps = React.ComponentPropsWithRef<'input'> & {
    error?: boolean;
    showPasswordToggle?: boolean;
};

export const Input = ({
    className,
    ref,
    type = 'text',
    error = false,
    showPasswordToggle = false,
    disabled,
    'aria-invalid': ariaInvalid,
    ...props
}: InputProps): React.JSX.Element => {
    const [isPasswordVisible, setIsPasswordVisible] = useState(false);

    const canTogglePassword = Boolean(showPasswordToggle && type === 'password');
    const resolvedType = canTogglePassword && isPasswordVisible ? 'text' : type;

    const inputClass = [
        css.input,
        error && css.error,
        canTogglePassword && css['with-toggle'],
        className,
    ]
        .filter(Boolean)
        .join(' ');

    const resolvedAriaInvalid = ariaInvalid ?? error;

    const handleTogglePassword = (): void => {
        setIsPasswordVisible(prev => !prev);
    };

    if (!canTogglePassword) {
        return (
            <input
                ref={ref}
                type={type}
                className={inputClass}
                disabled={disabled}
                aria-invalid={resolvedAriaInvalid || undefined}
                {...props}
            />
        );
    }

    return (
        <div className={css.wrapper}>
            <input
                ref={ref}
                type={resolvedType}
                className={inputClass}
                disabled={disabled}
                aria-invalid={resolvedAriaInvalid || undefined}
                {...props}
            />
            <button
                type="button"
                className={css.toggle}
                onClick={handleTogglePassword}
                disabled={disabled}
                aria-label={isPasswordVisible ? 'Hide password' : 'Show password'}
            >
                <svg
                    width={ICON_SIZE}
                    height={ICON_SIZE}
                    viewBox="0 0 24 24"
                    fill="none"
                    aria-hidden="true"
                >
                    <path
                        d="M1.5 12S5.25 5 12 5s10.5 7 10.5 7-3.75 7-10.5 7S1.5 12 1.5 12Z"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        strokeLinejoin="round"
                    />
                    <circle cx="12" cy="12" r="3" fill="currentColor" />
                    {isPasswordVisible && (
                        <path
                            d="M4 4L20 20"
                            stroke="currentColor"
                            strokeWidth="1.5"
                            strokeLinecap="round"
                        />
                    )}
                </svg>
            </button>
        </div>
    );
};
