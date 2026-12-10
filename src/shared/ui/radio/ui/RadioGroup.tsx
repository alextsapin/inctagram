'use client';

import { useId } from 'react';

import { type RadioOption } from '../lib/types';

import css from './radio-group.module.scss';

type RadioGroupProps = {
    options: RadioOption[];
    value: string; // value выбранного варианта
    onChange: (value: string) => void;
    // Общее имя всех кнопок группы: по нему браузер понимает, что они вместе,
    // и сам переключает выбор стрелками. У каждой группы на странице своё имя
    name: string;
    // id заголовка группы, который рисует экран: скринридер прочитает его перед вариантами
    labelledBy?: string;
    'aria-label'?: string;
};

export const RadioGroup = ({
    options,
    value,
    onChange,
    name,
    labelledBy,
    'aria-label': ariaLabel,
}: RadioGroupProps): React.JSX.Element => {
    // Основа для id каждой кнопки: так <label> связан со своей кнопкой
    const groupId = useId();

    return (
        <div
            role="radiogroup"
            aria-labelledby={labelledBy}
            aria-label={ariaLabel}
            className={css.group}
        >
            {options.map(option => {
                const inputId = `${groupId}-${option.value}`;
                const optionClass = option.disabled
                    ? `${css.option} ${css.disabled}`
                    : css.option;

                return (
                    <label key={option.value} htmlFor={inputId} className={optionClass}>
                        <input
                            id={inputId}
                            type="radio"
                            name={name}
                            value={option.value}
                            checked={option.value === value}
                            disabled={option.disabled}
                            className={css.radio}
                            onChange={() => onChange(option.value)}
                        />
                        {option.label}
                    </label>
                );
            })}
        </div>
    );
};
