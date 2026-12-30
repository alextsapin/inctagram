import { addMonths, startOfMonth } from 'date-fns';

export const YEARS_PER_PAGE = 12;

export type CalendarView =
    | { mode: 'days' }
    | { mode: 'months' }
    | { mode: 'years'; from: 'days' | 'months' };

export const yearPage = (year: number, current = new Date().getFullYear()): number[] => {
    // Страницы отсчитываем от конца диапазона, в который входит сегодняшний год.
    const end = current + Math.ceil((year - current) / YEARS_PER_PAGE) * YEARS_PER_PAGE;

    return Array.from({ length: YEARS_PER_PAGE }, (_, i) => end - YEARS_PER_PAGE + 1 + i);
};

export const moveMonth = (date: Date, offset: number): Date =>
    addMonths(startOfMonth(date), offset);

export const displayMonth = (date: Date, year: number, month = date.getMonth()): Date => {
    const result = startOfMonth(date);

    result.setFullYear(year, month, 1);

    return result;
};
