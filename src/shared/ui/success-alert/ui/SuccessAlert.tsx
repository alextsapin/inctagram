'use client';

import { useEffect, useState } from 'react';

import { createPortal } from 'react-dom';
import { useDispatch, useSelector } from 'react-redux';

import { Alert } from '@/shared/ui/alert';

import { hideSuccess, selectSuccessMessage } from '../model/successAlertSlice';

// Через сколько миллисекунд сообщение закрывается само
const AUTO_CLOSE_MS = 3000;

// Показывает зелёное сообщение из стора. Стоит один раз в корневом layout,
// поэтому сообщение не пропадает, когда после успеха открывается другая
// страница (например, профиль после публикации поста)
export const SuccessAlert = (): React.JSX.Element | null => {
    const message = useSelector(selectSuccessMessage);
    const dispatch = useDispatch();
    // Элемент, внутри которого рисуем сообщение: открытое окно или body
    const [container, setContainer] = useState<Element | null>(null);

    // Сообщение закрывается само через 3 секунды
    useEffect(() => {
        if (message === null) return;

        const timer = setTimeout(() => dispatch(hideSuccess()), AUTO_CLOSE_MS);

        return (): void => clearTimeout(timer);
    }, [message, dispatch]);

    // Диалог может открыться без смены маршрута или исчезнуть вместе со страницей.
    // Переносим портал только пока видно сообщение, не перезапуская таймер.
    useEffect(() => {
        if (message === null) return;

        const updateContainer = (): void => {
            const dialogs = document.querySelectorAll('dialog:modal');

            setContainer(dialogs[dialogs.length - 1] ?? document.body);
        };

        updateContainer();
        const observer = new MutationObserver(updateContainer);

        observer.observe(document.body, {
            subtree: true,
            childList: true,
            attributeFilter: ['open'],
        });

        return () => observer.disconnect();
    }, [message]);

    // container равен null только до первого эффекта: на сервере document нет
    if (!container) return null;

    return createPortal(
        <Alert
            global
            open={message !== null}
            onClose={() => dispatch(hideSuccess())}
            type="success"
            message={message ?? ''}
        />,
        container,
    );
};
