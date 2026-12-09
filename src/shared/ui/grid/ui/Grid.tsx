import { getResponsiveStyles } from '../lib/getResponsiveStyles';
import type { GridProps } from '../model/types';

import css from './grid.module.scss';

export const Grid = ({
    children,
    className,
    columns,
    gap,
}: GridProps): React.JSX.Element => {
    const style = {
        ...getResponsiveStyles('columns', columns),
        ...getResponsiveStyles('gap', gap),
    };

    return (
        <div className={[css.grid, className].filter(Boolean).join(' ')} style={style}>
            {children}
        </div>
    );
};
