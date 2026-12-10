import { getResponsiveStyles } from '../lib/getResponsiveStyles';
import type { GridItemProps } from '../model/types';

import css from './grid.module.scss';

export const GridItem = ({
    children,
    className,
    span,
    rowSpan,
}: GridItemProps): React.JSX.Element => {
    const style = {
        ...getResponsiveStyles('span', span),
        ...getResponsiveStyles('row-span', rowSpan),
    };

    return (
        <div className={[css.item, className].filter(Boolean).join(' ')} style={style}>
            {children}
        </div>
    );
};
