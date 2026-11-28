/* eslint-disable prettier/prettier */
/* eslint-disable no-magic-numbers */
import type { CSSProperties } from 'react';

import s from './skeleton.module.scss';

type SkeletonProps = {
    width?: CSSProperties['width'];
    height?: CSSProperties['height'];
    borderRadius?: CSSProperties['borderRadius'];
};

export const Skeleton = ({width = '100%', height = 24, borderRadius = 4}: SkeletonProps): React.JSX.Element => {
    return (
        <span
            className={s.skeleton}
            style={{ width, height, borderRadius }}
            aria-hidden="true"
        />
    );
};
