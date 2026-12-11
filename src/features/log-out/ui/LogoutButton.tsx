'use client';

import s from './logout-button.module.scss';
import { LogOutIcon } from './LogOutIcon';

type Props = {
    className?: string;
    onClick: () => void;
};

export const LogoutButton = ({ className, onClick }: Props): React.JSX.Element => (
    <button
        className={[s['logout-btn'], className].filter(Boolean).join(' ')}
        type="button"
        aria-haspopup="dialog"
        onClick={onClick}
    >
        <LogOutIcon width={24} height={24} />
        <span>Log out</span>
    </button>
);
