import type { ReactNode } from 'react';

import css from './container.module.scss';

type ContainerProps = {
    children?: ReactNode;
    className?: string;
    /** Adds 15px on each side below the md breakpoint by default. */
    mobilePadding?: boolean;
};

export const Container = ({
    children,
    className,
    mobilePadding = true,
}: ContainerProps): React.JSX.Element => {
    const classes = [css.container, mobilePadding && css['mobile-padding'], className]
        .filter(Boolean)
        .join(' ');

    return <div className={classes}>{children}</div>;
};
