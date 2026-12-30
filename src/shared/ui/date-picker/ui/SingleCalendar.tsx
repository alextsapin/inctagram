import { useLayoutEffect, useRef } from 'react';

import { Chevron, DayPicker, defaultLocale } from '@daypicker/react';
import { format } from 'date-fns';

import {
    type CalendarView,
    displayMonth,
    moveMonth,
    yearPage,
    YEARS_PER_PAGE,
} from '../lib/calendarNavigation';

import { calendarProps } from './calendarProps';
import css from './date-picker.module.scss';
import { PeriodGrid } from './PeriodGrid';

type Props = {
    view: CalendarView;
    setView: (view: CalendarView) => void;
    month: Date;
    selected?: Date;
    onMonthChange: (date: Date) => void;
    onSelect: (selected: Date | undefined, day: Date) => void;
};

const locale = { ...defaultLocale, ...calendarProps.locale };

export const SingleCalendar = ({
    view,
    setView,
    month,
    selected,
    onMonthChange,
    onSelect,
}: Props): React.JSX.Element => {
    const { mode } = view;
    const year = month.getFullYear();
    const today = new Date();
    const years = yearPage(year, today.getFullYear());
    const monthName = format(month, 'LLLL', { locale });
    const range = `${years[0]} – ${years[years.length - 1]}`;
    const period = { days: `${monthName} ${year}`, months: String(year), years: range }[
        mode
    ];
    const step = { days: 'month', months: 'year', years: `${YEARS_PER_PAGE} years` }[
        mode
    ];
    const calendar = useRef<HTMLDivElement>(null);
    const monthButton = useRef<HTMLButtonElement>(null);
    const yearButton = useRef<HTMLButtonElement>(null);
    const returnFocus = useRef<'months' | 'years' | null>(null);

    useLayoutEffect(() => {
        calendar.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }, [month, mode]);

    useLayoutEffect(() => {
        if (mode === 'days' && returnFocus.current) {
            const button = returnFocus.current === 'months' ? monthButton : yearButton;

            button.current?.focus();
            returnFocus.current = null;
        }
    }, [mode]);

    const periodIndex = (date: Date): number => {
        if (mode === 'years') return years.indexOf(date.getFullYear());

        return year === date.getFullYear() ? date.getMonth() : -1;
    };

    const navigate = (direction: number): void => {
        if (mode === 'days') {
            onMonthChange(moveMonth(month, direction));
        } else {
            const offset = mode === 'months' ? direction : direction * YEARS_PER_PAGE;

            onMonthChange(displayMonth(month, year + offset));
        }
    };

    const choose = (index: number): void => {
        const next = view.mode === 'years' ? view.from : 'days';

        onMonthChange(
            mode === 'years'
                ? displayMonth(month, years[index])
                : displayMonth(month, year, index),
        );
        if (next === 'days' && mode !== 'days') returnFocus.current = mode;
        setView({ mode: next });
    };

    return (
        <div
            ref={calendar}
            className={`${css.calendar} ${css.single}`}
            role="group"
            aria-label={`Choose ${mode.slice(0, -1)}`}
        >
            <div className={css.header}>
                <span className={css.announcement} role="status" aria-atomic="true">
                    {period}
                </span>
                {mode === 'days' && (
                    <button
                        type="button"
                        ref={monthButton}
                        className={css.title}
                        aria-label={`Choose month, ${monthName}`}
                        onClick={() => setView({ mode: 'months' })}
                    >
                        {monthName}
                    </button>
                )}
                {mode === 'years' ? (
                    range
                ) : (
                    <button
                        type="button"
                        ref={yearButton}
                        className={css.title}
                        aria-label={`Choose year, ${year}`}
                        onClick={() => setView({ mode: 'years', from: mode })}
                    >
                        {year}
                    </button>
                )}
                <div className={css.arrows}>
                    <button
                        type="button"
                        className={css['nav-button']}
                        aria-label={`Previous ${step}`}
                        onClick={() => navigate(-1)}
                    >
                        <Chevron className={css.chevron} orientation="left" />
                    </button>
                    <button
                        type="button"
                        className={css['nav-button']}
                        aria-label={`Next ${step}`}
                        onClick={() => navigate(1)}
                    >
                        <Chevron className={css.chevron} orientation="right" />
                    </button>
                </div>
            </div>
            {mode === 'days' ? (
                <DayPicker
                    {...calendarProps}
                    classNames={{ ...calendarProps.classNames, root: css.days }}
                    hideNavigation
                    styles={{ month_caption: { display: 'none' } }}
                    mode="single"
                    selected={selected}
                    month={month}
                    onMonthChange={onMonthChange}
                    onSelect={onSelect}
                />
            ) : (
                <PeriodGrid
                    key={mode}
                    period={period}
                    labels={
                        mode === 'years'
                            ? years.map(String)
                            : Array.from({ length: 12 }, (_, i) =>
                                  format(displayMonth(month, year, i), 'LLL', { locale }),
                              )
                    }
                    active={periodIndex(month)}
                    current={periodIndex(today)}
                    selected={selected && periodIndex(selected)}
                    onChoose={choose}
                />
            )}
        </div>
    );
};
