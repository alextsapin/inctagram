'use client';

import { useEffect, useId, useRef } from 'react';

import { CloseIcon } from '../../icons/CloseIcon';

import css from './modal.module.scss';

const DEFAULT_WIDTH = 378;

// Окно закрылось, а под ним осталось другое открытое окно (например, окно создания поста
// под вопросом «Close»). Браузер возвращает фокус туда, где он был до открытия верхнего
// окна. Если там ничего не было, фокус остаётся в закрытом окне и уходит на страницу.
// Тогда Esc нажимается мимо окон, наш обработчик его не видит, и Chrome может закрыть
// нижнее окно сам, хотя мы это запрещаем. Поэтому возвращаем фокус в открытое окно
const focusDialogBelow = (): void => {
    // Фокус уже внутри открытого окна: браузер вернул его сам, ничего не делаем
    if (document.activeElement?.closest('dialog[open]')) return;

    const openDialogs = document.querySelectorAll<HTMLDialogElement>('dialog[open]');

    openDialogs[openDialogs.length - 1]?.focus();
};

type ModalProps = {
    open: boolean;
    onClose: () => void;
    onAfterClose?: () => void;
    title?: string;
    width?: number;
    closeOnOverlayClick?: boolean;
    headerLeft?: React.ReactNode; // слева в шапке, например стрелка «назад»
    headerRight?: React.ReactNode; // справа в шапке вместо крестика, например кнопка Next
    noPadding?: boolean; // тело без отступов: фото прилегает к краям окна
    actions?: React.ReactNode; // кнопки внизу окна (OK, Yes / No)
    actionsAlign?: 'end' | 'between'; // кнопки справа или по краям
    closeOutside?: boolean; // крестик снаружи окна, у его правого верхнего угла
    centerOnContent?: boolean; // по центру контента справа от сайдбара, а не экрана
    children: React.ReactNode;
};

export const Modal = ({
    open,
    onClose,
    onAfterClose,
    title,
    width = DEFAULT_WIDTH,
    closeOnOverlayClick = true,
    headerLeft,
    headerRight,
    noPadding = false,
    actions,
    actionsAlign = 'end',
    closeOutside = false,
    centerOnContent = false,
    children,
}: ModalProps): React.JSX.Element => {
    const dialogRef = useRef<HTMLDialogElement>(null);
    const previousFocusRef = useRef<HTMLElement | null>(null);
    const titleId = useId();

    useEffect(() => {
        const dialog = dialogRef.current;

        return () => {
            const previousFocus = previousFocusRef.current;

            // Перехваченный маршрут может сразу удалить открытый dialog из DOM.
            // В этом случае браузер оставляет фокус на body.
            if (!dialog?.open || dialog.isConnected || !previousFocus) return;

            window.requestAnimationFrame(() => {
                if (
                    document.activeElement === document.body &&
                    !document.querySelector('dialog:modal') &&
                    previousFocus.isConnected &&
                    previousFocus.getClientRects().length > 0
                ) {
                    previousFocus.focus({ preventScroll: true });
                }
            });
        };
    }, []);

    // Открываем и закрываем <dialog> вслед за пропом open
    useEffect(() => {
        const dialog = dialogRef.current;

        if (!dialog) return;

        if (open && !dialog.open) {
            previousFocusRef.current =
                document.activeElement instanceof HTMLElement
                    ? document.activeElement
                    : null;
            dialog.showModal();
        }

        if (!open && dialog.open) {
            dialog.close();
            previousFocusRef.current = null;
            focusDialogBelow();
            onAfterClose?.();
        }
    }, [open, onAfterClose]);

    // Сама модалка никогда не закрывается — она только сообщает родителю через onClose,
    // что пользователь хочет её закрыть. Закрывает родитель, поставив open={false}.
    // Так родитель может, например, сначала спросить «Точно закрыть?».

    // Esc: не даём браузеру закрыть окно самому и спрашиваем родителя
    const handleKeyDown = (event: React.KeyboardEvent<HTMLDialogElement>): void => {
        if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            onClose();
        }
    };

    // Запасной вариант: другие способы «закрыть» окно (например, кнопка «Назад» на Android)
    const handleCancel = (event: React.SyntheticEvent<HTMLDialogElement>): void => {
        event.preventDefault();
        onClose();
    };

    // Клик по затемнённому фону приходит на сам <dialog>, клик по окну — на его содержимое
    const handleClick = (event: React.MouseEvent<HTMLDialogElement>): void => {
        const clickedOnOverlay = event.target === event.currentTarget;

        if (closeOnOverlayClick && clickedOnOverlay) {
            onClose();
        }
    };

    // Своя шапка: если передан headerLeft или headerRight,
    // заголовок встаёт по центру, а справа вместо крестика — headerRight
    const hasCustomHeader = Boolean(headerLeft || headerRight);

    const headerClass = [css.header, hasCustomHeader && css['header-centered']]
        .filter(Boolean)
        .join(' ');

    const bodyClass = [css.body, noPadding && css['no-padding']]
        .filter(Boolean)
        .join(' ');

    const modalClass = [
        css.modal,
        closeOutside && css['modal-close-outside'],
        centerOnContent && css['center-on-content'],
    ]
        .filter(Boolean)
        .join(' ');

    const actionsClass = [
        css.actions,
        actionsAlign === 'between' && css['actions-between'],
    ]
        .filter(Boolean)
        .join(' ');

    const closeButton = (
        <button
            type="button"
            className={closeOutside ? `${css.close} ${css['close-outside']}` : css.close}
            aria-label="Close"
            onClick={onClose}
        >
            <CloseIcon />
        </button>
    );

    const content = (
        <>
            {title && (
                <div className={headerClass}>
                    {hasCustomHeader && (
                        <div className={css['header-left']}>{headerLeft}</div>
                    )}
                    <h2 id={titleId} className={css.title}>
                        {title}
                    </h2>
                    {hasCustomHeader && (
                        <div className={css['header-right']}>{headerRight}</div>
                    )}
                    {!hasCustomHeader && !closeOutside && closeButton}
                </div>
            )}

            {title ? (
                <div className={bodyClass}>
                    {children}
                    {actions && <div className={actionsClass}>{actions}</div>}
                </div>
            ) : (
                children
            )}
        </>
    );

    return (
        // Линтер не любит обработчики событий у <dialog>, но здесь они нужны:
        // клик по фону и Esc — стандартные способы закрыть модальное окно.
        // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
        <dialog
            ref={dialogRef}
            className={modalClass}
            style={{ width }}
            aria-labelledby={title ? titleId : undefined}
            onKeyDown={handleKeyDown}
            onCancel={handleCancel}
            onClick={handleClick}
        >
            {closeOutside && closeButton}
            {closeOutside ? <div className={css.scrollport}>{content}</div> : content}
        </dialog>
    );
};
