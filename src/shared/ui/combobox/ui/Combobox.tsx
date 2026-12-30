'use client';

import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';

import { useCloseOnOutsideClick } from '@/shared/hooks';
import { CloseSmallIcon } from '@/shared/ui/icons';
import { SelectArrowIcon, type SelectOption } from '@/shared/ui/select';

import { filterOptions } from '../lib/filterOptions';
import type { ComboboxProps } from '../lib/types';
import { usePopup } from '../lib/usePopup';

import css from './combobox.module.scss';
import { Options } from './Options';

export const Combobox = ({
    options,
    value,
    onChange,
    onBlur,
    ref,
    placeholder,
    disabled,
    id,
    name,
    className,
    error,
    noResultsText = 'No results found',
    clearLabel = 'Clear search',
    toggleLabel = 'Toggle options',
    ...aria
}: ComboboxProps): React.JSX.Element => {
    const root = useRef<HTMLDivElement>(null);
    const listId = useId();
    const [query, setQuery] = useState<string | null>(null);
    const [index, setIndex] = useState(0);
    const open = query !== null && !disabled;
    const selected = useMemo(
        () => options.find(item => item.value === value),
        [options, value],
    );
    const sorted = useMemo(
        () => [...options].sort((a, b) => a.label.localeCompare(b.label, 'en')),
        [options],
    );
    const results = useMemo(
        () => (open ? filterOptions(sorted, query) : []),
        [sorted, query, open],
    );
    const active = Math.min(index, results.length - 1);
    const panel = usePopup(root, open, active, query);
    const input = (): HTMLInputElement | null | undefined =>
        root.current?.querySelector('input');
    const close = (): void => setQuery(null);
    const search = (text: string): void => {
        setQuery(text);
        setIndex(0);
    };
    const show = (up = false): void => {
        input()?.focus();
        setQuery('');
        const initial = up ? Math.max(0, sorted.length - 1) : 0;

        setIndex(selected ? sorted.indexOf(selected) : initial);
    };
    const choose = (option: SelectOption): void => {
        onChange(option.value);
        close();
    };

    useLayoutEffect(() => {
        if (disabled) close();
        const field = input();

        if (!open && field === document.activeElement) field?.select();
    }, [disabled, open, value]);

    useCloseOnOutsideClick(root, open, close);

    const keyDown = (event: React.KeyboardEvent<HTMLInputElement>): void => {
        if (event.nativeEvent.isComposing) return;
        const { key } = event;

        if (key === 'ArrowDown' || key === 'ArrowUp') {
            event.preventDefault();
            const next = active + (key === 'ArrowDown' ? 1 : -1);

            if (!open) show(key === 'ArrowUp');
            else if (next >= 0 && next < results.length) setIndex(next);
        } else if (open && key === 'Enter') {
            event.preventDefault();
            if (results[active]) choose(results[active]);
        } else if (key === 'Tab') close();
    };

    return (
        <div ref={root} className={`${css.root} ${className ?? ''}`}>
            <input
                {...aria}
                id={id}
                name={name}
                ref={ref}
                className={css.input}
                autoComplete="off"
                role="combobox"
                aria-autocomplete="list"
                aria-expanded={open}
                aria-invalid={error || undefined}
                aria-controls={open ? listId : undefined}
                aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
                disabled={disabled}
                placeholder={open ? selected?.label || placeholder : placeholder}
                value={open ? query : selected?.label ?? ''}
                onFocus={event => event.currentTarget.select()}
                onClick={() => {
                    if (!open) show();
                }}
                onBlur={() => {
                    close();
                    onBlur?.();
                }}
                onKeyDown={keyDown}
                onChange={event => search(event.currentTarget.value)}
            />
            {open && query && (
                <button
                    className={css.clear}
                    type="button"
                    aria-label={clearLabel}
                    tabIndex={-1}
                    onMouseDown={event => event.preventDefault()}
                    onClick={() => {
                        search('');
                        input()?.focus();
                    }}
                >
                    <CloseSmallIcon width={24} height={24} aria-hidden="true" />
                </button>
            )}
            <button
                className={css.toggle}
                type="button"
                aria-label={toggleLabel}
                disabled={disabled}
                tabIndex={-1}
                onMouseDown={event => event.preventDefault()}
                onClick={() => (open ? close() : show())}
            >
                <SelectArrowIcon />
            </button>
            {open && (
                <div
                    popover="manual"
                    ref={panel}
                    className={css.panel}
                    onMouseDownCapture={event => event.preventDefault()}
                >
                    <Options
                        key={query}
                        label={aria['aria-label'] ?? placeholder}
                        id={listId}
                        options={results}
                        value={value}
                        query={query}
                        active={active}
                        choose={choose}
                    />
                    {!results.length && (
                        <div className={css.empty} role="status">
                            {noResultsText}
                        </div>
                    )}
                </div>
            )}
        </div>
    );
};
