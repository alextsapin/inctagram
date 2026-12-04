import { UserProfileSkeleton } from '@/pages/user-profile';

// Пока сервер получает профиль и посты с бэкенда, Next сразу показывает эту заглушку,
// а готовую страницу присылает следом в том же ответе (стриминг).
// Статус ответа уходит вместе с заглушкой, до проверки профиля. Поэтому для
// несуществующего профиля статус 200, а не 404. Next сам добавляет на такую страницу
// <meta name="robots" content="noindex">, и в поиск она не попадает.
const ProfileLoading = (): React.JSX.Element => <UserProfileSkeleton />;

export default ProfileLoading;
