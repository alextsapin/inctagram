import type { CSSProperties } from 'react';

import s from './skeleton.module.scss';

type SkeletonProps = {
    width?: CSSProperties['width'];
    height?: CSSProperties['height'];
    borderRadius?: CSSProperties['borderRadius'];
};

const WIDTH_DEFAULT = '100%';
const HEIGHT_DEFAULT = 24;
const BORDER_RADIUS_DEFAULT = 4;

export const Skeleton = ({
    width = WIDTH_DEFAULT,
    height = HEIGHT_DEFAULT,
    borderRadius = BORDER_RADIUS_DEFAULT,
}: SkeletonProps): React.JSX.Element => {
    return (
        <span
            className={s.skeleton}
            style={{ width, height, borderRadius }}
            aria-hidden="true"
        />
    );
};
