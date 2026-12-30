'use client';

import { useEffect, useRef, useState } from 'react';

import { startOfMonth } from 'date-fns';

import { useCloseOnOutsideClick } from '@/shared/hooks';

import type { CalendarView } from '../lib/calendarNavigation';
import { formatDate } from '../lib/formatDate';
import { maskDate } from '../lib/maskDate';
import { parseDate } from '../lib/parseDate';

import { CalendarIcon } from './CalendarIcon';
import css from './date-picker.module.scss';
import { SingleCalendar } from './SingleCalendar';

type DatePickerProps = {
    value?: Date;
    // Получает дату, когда её выбрали в календаре или ввели полностью,
    // и undefined, когда поле очистили
    onChange: (date: Date | undefined) => void;
    id?: string;
    placeholder?: string;
    error?: boolean;
    disabled?: boolean;
    // Растянуть поле на всю ширину родителя, например в форме настроек профиля
    fullWidth?: boolean;
};

export const DatePicker = ({
    value,
    onChange,
    id,
    placeholder = 'dd/mm/yyyy',
    error = false,
    disabled = false,
    fullWidth = false,
}: DatePickerProps): React.JSX.Element => {
    const [view, setView] = useState<CalendarView | null>(null);
    const isOpen = !!view && !disabled;
    const trigger = useRef<HTMLButtonElement>(null);
    const rootRef = useRef<HTMLDivElement>(null);

    // Что напечатано в поле. Хранится отдельно от value:
    // пока человек печатает «12/12/19», это ещё не дата
    const [text, setText] = useState(value ? formatDate(value) : '');

    const [month, setMonth] = useState(() => startOfMonth(value ?? new Date()));
    const timestamp = value?.getTime();

    useEffect(() => {
        const date = timestamp === undefined ? undefined : new Date(timestamp);

        setText(date ? formatDate(date) : '');
        setMonth(startOfMonth(date ?? new Date()));
        setView(previous => (previous && !disabled ? { mode: 'days' } : null));
    }, [timestamp, disabled]);

    const close = (): void => setView(null);
    const openOrClose = (): void => {
        setMonth(startOfMonth(value ?? new Date()));
        setView(isOpen ? null : { mode: 'days' });
    };

    useCloseOnOutsideClick(rootRef, isOpen, close, () => {
        close();
        trigger.current?.focus();
    });

    const handleTextChange = (event: React.ChangeEvent<HTMLInputElement>): void => {
        const masked = maskDate(event.target.value);
        const date = parseDate(masked);

        setText(masked);

        if (masked === '') {
            onChange(undefined);
        } else if (date) {
            onChange(date);
            setMonth(startOfMonth(date));
            if (isOpen) setView({ mode: 'days' });
        }
    };

    // Ушли из поля, а дата не дописана или такой нет (31/02/1989):
    // возвращаем последнюю правильную дату, чтобы поле и форма не расходились
    const handleBlur = (): void => {
        if (!parseDate(text)) {
            setText(value ? formatDate(value) : '');
        }
    };

    // Библиотека передаёт два аргумента: выбранную дату и день, по которому кликнули.
    // Берём второй: так повторный клик по выбранному дню не сбрасывает дату.
    const handleSelect = (_selected: Date | undefined, clickedDay: Date): void => {
        onChange(clickedDay);
        setText(formatDate(clickedDay));
        close();
    };

    const fieldClass = error ? `${css.field} ${css.error}` : css.field;
    const rootClass = fullWidth ? `${css.root} ${css['full-width']}` : css.root;

    return (
        <div ref={rootRef} className={rootClass}>
            <div className={`${fieldClass} ${css.typed}`}>
                <input
                    id={id}
                    className={css.input}
                    aria-invalid={error}
                    // Цифровая клавиатура на телефоне
                    inputMode="numeric"
                    placeholder={placeholder}
                    value={text}
                    disabled={disabled}
                    onChange={handleTextChange}
                    onBlur={handleBlur}
                />

                <button
                    type="button"
                    className={css['icon-button']}
                    ref={trigger}
                    aria-label="Open calendar"
                    aria-expanded={isOpen}
                    disabled={disabled}
                    onClick={openOrClose}
                >
                    <CalendarIcon />
                </button>
            </div>

            {isOpen && (
                <div className={css.popup}>
                    <SingleCalendar
                        view={view}
                        setView={setView}
                        selected={value}
                        month={month}
                        onMonthChange={setMonth}
                        onSelect={handleSelect}
                    />
                </div>
            )}
        </div>
    );
};
