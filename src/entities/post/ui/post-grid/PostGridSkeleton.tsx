import { Grid, GridItem } from '@/shared/ui/grid';
import { Skeleton } from '@/shared/ui/skeleton';

import s from './post-grid.module.scss';

// Два ряда по 4 плитки, как сетка на широком экране
const TILES_COUNT = 8;
const TILE_RADIUS = 2;

// Заглушка сетки постов, пока загружается страница профиля.
// Сетка та же (s.grid), что у PostGrid, поэтому плитки совпадают с настоящими по размеру
export const PostGridSkeleton = (): React.JSX.Element => (
    <div aria-hidden="true">
        <Grid className={s.grid}>
            {Array.from({ length: TILES_COUNT }, (_, index) => (
                <GridItem key={index} className={`${s.cell} ${s['skeleton-item']}`}>
                    <Skeleton height="100%" borderRadius={TILE_RADIUS} />
                </GridItem>
            ))}
        </Grid>
    </div>
);
