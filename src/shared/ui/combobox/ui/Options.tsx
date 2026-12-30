import { useState } from 'react';

import type { SelectOption } from '@/shared/ui/select';

import css from './combobox.module.scss';

const ROW_HEIGHT = 36;
const WINDOW_SIZE = 30;
const OVERSCAN = 10;
const VIRTUAL_THRESHOLD = 500;

type OptionsProps = {
    id: string;
    label?: string;
    options: readonly SelectOption[];
    value: string;
    query: string;
    active: number;
    choose: (option: SelectOption) => void;
};

const highlight = (label: string, query: string): React.ReactNode => {
    const term = query.trim().toLowerCase();

    if (!term) return label;

    const start = label.toLowerCase().indexOf(term);
    const end = start + term.length;

    return (
        <>
            {label.slice(0, start)}
            <mark>{label.slice(start, end)}</mark>
            {label.slice(end)}
        </>
    );
};

export const Options = ({
    id,
    label,
    options,
    value,
    query,
    active,
    choose,
}: OptionsProps): React.JSX.Element => {
    const [start, setStart] = useState(0);
    const virtual = options.length > VIRTUAL_THRESHOLD;
    const first = virtual
        ? Math.min(start, Math.max(0, options.length - WINDOW_SIZE))
        : 0;
    const end = virtual ? Math.min(first + WINDOW_SIZE, options.length) : options.length;

    const renderOption = (index: number): React.JSX.Element => {
        const option = options[index];

        return (
            <li
                key={option.value}
                id={`${id}-${index}`}
                role="option"
                aria-selected={value === option.value}
                aria-setsize={options.length}
                aria-posinset={index + 1}
                className={index === active ? `${css.option} ${css.active}` : css.option}
                title={option.label}
                style={
                    virtual ? { top: index * ROW_HEIGHT, height: ROW_HEIGHT } : undefined
                }
                onClickCapture={() => choose(option)}
            >
                {option.icon}
                <span>{highlight(option.label, query)}</span>
            </li>
        );
    };

    return (
        <ul
            id={id}
            role="listbox"
            aria-label={label}
            className={virtual ? `${css.list} ${css.virtual}` : css.list}
            onScroll={
                virtual
                    ? event =>
                          setStart(
                              Math.max(
                                  0,
                                  Math.floor(event.currentTarget.scrollTop / ROW_HEIGHT) -
                                      OVERSCAN,
                              ),
                          )
                    : undefined
            }
        >
            {virtual && (
                <li aria-hidden="true" style={{ height: options.length * ROW_HEIGHT }} />
            )}
            {active >= 0 && active < first && renderOption(active)}
            {Array.from({ length: end - first }, (_, i) => renderOption(first + i))}
            {active >= end && renderOption(active)}
        </ul>
    );
};
