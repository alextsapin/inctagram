import type { CSSProperties } from 'react';

import { breakpoints, type Breakpoint, type ResponsiveValue } from '../model/types';

type GridProperty = 'columns' | 'gap' | 'span' | 'row-span';
type ResponsiveStyles = CSSProperties &
    Partial<Record<`--grid-${GridProperty}-${Breakpoint}`, number | string>>;

export const getResponsiveStyles = (
    property: GridProperty,
    value?: ResponsiveValue<number>,
): ResponsiveStyles => {
    const values = typeof value === 'number' ? { xs: value } : value;
    const styles: ResponsiveStyles = {};

    breakpoints.forEach(breakpoint => {
        const entry = values?.[breakpoint];

        if (entry === undefined) return;

        const variable = `--grid-${property}-${breakpoint}` as const;

        if (property === 'gap') {
            if (Number.isFinite(entry) && entry >= 0) styles[variable] = `${entry}px`;
        } else if (Number.isSafeInteger(entry) && entry > 0) {
            styles[variable] = entry;
        }
    });

    return styles;
};
