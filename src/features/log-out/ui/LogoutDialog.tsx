'use client';

import { Button } from '@/shared/ui/button';
import { Modal } from '@/shared/ui/modal';

import { useLogout } from '../model/useLogout';

import s from './logout-button.module.scss';

const LOGOUT_MODAL_WIDTH = 438;

type Props = {
    userEmail: string;
    open: boolean;
    onClose: () => void;
    onAfterClose: () => void;
};

export const LogoutDialog = ({
    userEmail,
    open,
    onClose,
    onAfterClose,
}: Props): React.JSX.Element => {
    const { mutate: logout, isPending, error, reset } = useLogout();

    const handleClose = (): void => {
        onClose();
        reset();
    };

    return (
        <Modal
            open={open}
            onClose={handleClose}
            onAfterClose={onAfterClose}
            title="Log Out"
            width={LOGOUT_MODAL_WIDTH}
            actions={
                <>
                    <Button
                        variant="outlined"
                        onClick={() => logout()}
                        disabled={isPending}
                    >
                        Yes
                    </Button>
                    <Button onClick={handleClose} disabled={isPending}>
                        No
                    </Button>
                </>
            }
        >
            <p>
                Do you really want to log out of your account &quot;
                <strong>{userEmail}</strong>&quot;?
            </p>
            {error && <p className={s.error}>{error.message}</p>}
        </Modal>
    );
};
