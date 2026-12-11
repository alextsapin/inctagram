import type { ReactNode } from 'react';

// The layout tests check this list against shared/styles/breakpoints.scss.
export const breakpoints = ['xs', 'sm', 'md', 'lg', 'xl'] as const;

export type Breakpoint = (typeof breakpoints)[number];
/** Values apply from their breakpoint up to the next specified breakpoint. */
export type ResponsiveValue<T> = T | Partial<Record<Breakpoint, T>>;

type GridElementProps = {
    children?: ReactNode;
    className?: string;
};

export type GridProps = GridElementProps & {
    /** Defaults to 12 columns below the first specified breakpoint. */
    columns?: ResponsiveValue<number>;
    /** Gap in CSS pixels, defaulting to 12px. Column gaps shrink in narrow grids. */
    gap?: ResponsiveValue<number>;
};

export type GridItemProps = GridElementProps & {
    /** Defaults to 1 and is capped at the current grid's column count. */
    span?: ResponsiveValue<number>;
    /** Defaults to 1 below the first specified breakpoint. */
    rowSpan?: ResponsiveValue<number>;
};
