// Тело PUT /api/v1/profile (UpdateProfileDto).
// Все поля необязательные: отсутствует — не меняем, null — очищаем.
// В Swagger username тоже nullable, но null бэкенд игнорирует, поэтому в типе
// оставляем string, чтобы случайно не отправить null.
// firstName, lastName, dateOfBirth, country и city — по контракту, который бэкенд
// согласовал для задачи «Сохранение General Information». В Swagger их пока нет.
export type UpdateProfileDto = {
    username?: string;
    // Обязательные в форме, очистить нельзя, поэтому без null
    firstName?: string;
    lastName?: string;
    // Дата без времени: 'YYYY-MM-DD'
    dateOfBirth?: string | null;
    country?: string | null;
    city?: string | null;
    // «About me»
    description?: string | null;
    // Только null: удаляет загруженный аватар. Файл загружает uploadAvatar
    avatar?: null;
};

// Ответ GET /api/v1/profile: свой профиль для формы настроек, нужен токен.
// В публичном профиле имени и даты рождения нет: это личные данные.
// Незаполненные поля приходят null. Эндпоинт по согласованному контракту,
// в Swagger его пока нет.
export type OwnProfile = {
    uid: string;
    username: string;
    firstName: string | null;
    lastName: string | null;
    // Дата без времени: 'YYYY-MM-DD'
    dateOfBirth: string | null;
    country: string | null;
    city: string | null;
    // «About me»
    description: string | null;
    avatar: string | null;
};

// Ответ PUT /api/v1/profile/avatar. Форма подтверждена бэкендом 27-28.11.2026:
// других полей нет.
export type UploadAvatarResponse = {
    avatarUrl: string;
    avatarPreviewUrl: string;
};

// Ответ GET /api/v1/{username}/profile (ProfileResponseDto).
export type Profile = {
    uid: string;
    username: string;
    avatar: string | null;
    // Заглушка на бэкенде: содержит только uid самого пользователя.
    subscriptions: string[];
    // Заглушка на бэкенде: всегда 1 (сам пользователь).
    followers: number;
    // Количество созданных постов.
    publications: number;
    // «About me».
    description: string | null;
};
