import Link from 'next/link';

import css from './not-found.module.scss';

// 404 для профиля: username не существует. Next показывает этот файл,
// когда страница профиля вызывает notFound()
const ProfileNotFound = (): React.JSX.Element => (
    <main className={css.root}>
        <h1 className={css.title}>Profile not found</h1>
        <p className={css.text}>The profile you are looking for doesn&apos;t exist.</p>
        <Link href="/" className={css.link}>
            Back to Main
        </Link>
    </main>
);

export default ProfileNotFound;
