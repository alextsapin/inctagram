import { Grid, GridItem } from '@/shared/ui/grid';
import { PostCard } from '@/widgets/post-card';
import { RegisteredUsers } from '@/widgets/registered-users';

import { getMainPageData } from '../api/getMainPageData';

import style from './main.module.scss';

const COUNTER_LENGTH = 6;

export const Main = async (): Promise<React.JSX.Element> => {
    const data = await getMainPageData();

    if (data.source === 'unavailable') {
        return (
            <p role="alert">
                Publications are temporarily unavailable. Please try again later.
            </p>
        );
    }

    const { posts, registeredUsersCount } = data;
    const registeredUsers = String(registeredUsersCount).padStart(COUNTER_LENGTH, '0');

    return (
        <>
            <RegisteredUsers values={registeredUsers} />

            {posts.length === 0 ? (
                <p className={style.empty}>No posts yet.</p>
            ) : (
                <Grid className={style.grid}>
                    {posts.map(post => (
                        <GridItem className={style.cell} key={post.id}>
                            <PostCard
                                postId={post.id}
                                username={post.author.username}
                                authorAvatar={
                                    post.author.avatarUrl ?? '/profile/avatar.png'
                                }
                                createdAt={post.createdAt}
                                postText={post.description}
                                images={post.photos.map(photo => ({
                                    id: String(photo.id),
                                    url: photo.url,
                                }))}
                            />
                        </GridItem>
                    ))}
                </Grid>
            )}
        </>
    );
};
