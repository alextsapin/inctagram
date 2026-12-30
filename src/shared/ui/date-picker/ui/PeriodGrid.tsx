import { useLayoutEffect, useRef, useState } from 'react';

import css from './date-picker.module.scss';

const COLUMNS = 3;
const offsets: Record<string, number> = {
    ArrowLeft: -1,
    ArrowRight: 1,
    ArrowUp: -COLUMNS,
    ArrowDown: COLUMNS,
};

type Props = {
    labels: string[];
    period: string;
    active: number;
    current: number;
    selected?: number;
    onChoose: (index: number) => void;
};

export const PeriodGrid = ({
    labels,
    period,
    active,
    current,
    selected,
    onChoose,
}: Props): React.JSX.Element => {
    const [cursor, setCursor] = useState(active);
    const target = useRef<HTMLButtonElement>(null);

    useLayoutEffect(() => {
        target.current?.focus();
    }, [cursor]);

    const move = (event: React.KeyboardEvent<HTMLButtonElement>, index: number): void => {
        const delta = offsets[event.key];

        if (!delta) return;
        event.preventDefault();
        const next = index + delta;

        if (next >= 0 && next < labels.length) setCursor(next);
    };

    return (
        <div className={css.periods} role="group" aria-label={period}>
            {labels.map((label, index) => (
                <button
                    key={label}
                    type="button"
                    className={css.period}
                    tabIndex={cursor === index ? 0 : -1}
                    ref={cursor === index ? target : undefined}
                    aria-current={current === index ? 'date' : undefined}
                    aria-pressed={selected === index}
                    data-active={active === index}
                    onKeyDown={event => move(event, index)}
                    onClick={() => onChoose(index)}
                >
                    {label}
                </button>
            ))}
        </div>
    );
};
