import { Post } from '@/entities/post/model/type';
import { Grid, GridItem } from '@/shared/ui/grid';

import s from './post-grid.module.scss';
import { PostGridItem } from './PostGridItem';

type Props = {
    posts: Post[];
};
export const PostGrid = ({ posts }: Props): React.JSX.Element => {
    if (posts.length === 0) {
        return <div className={s.empty}>No posts yet.</div>;
    }

    return (
        <Grid className={s.grid}>
            {posts.map(post => (
                <GridItem
                    className={s.cell}
                    // Ссылки тоже в key: если у поста поменялось превью или фото
                    // (например, превью появилось после обновления данных), плитка
                    // создаётся заново, и состояние загрузки начинается с нуля
                    key={`${post.id}:${post.previewUrl ?? ''}:${
                        post.images[0]?.url ?? ''
                    }`}
                >
                    <PostGridItem
                        postId={post.id}
                        previewUrl={post.previewUrl}
                        photoUrl={post.images[0]?.url}
                    />
                </GridItem>
            ))}
        </Grid>
    );
};
