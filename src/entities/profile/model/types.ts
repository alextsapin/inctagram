// Тело PUT /api/v1/profile (UpdateProfileDto).
// Все поля необязательные: отсутствует — не меняем, null — очищаем.
// В Swagger username тоже nullable, но null бэкенд игнорирует, поэтому в типе
// оставляем string, чтобы случайно не отправить null.
export type UpdateProfileDto = {
    username?: string;
    // Обязательные в форме, очистить нельзя, поэтому без null
    firstName?: string;
    lastName?: string;
    // Дата без времени в формате 'dd.mm.yyyy', например '31.12.1995'.
    // Без null: сохранённую дату бэкенд стереть не даёт
    dateOfBirth?: string;
    country?: string | null;
    city?: string | null;
    // «About me». В Swagger есть и старое имя description, но aboutMe главнее
    aboutMe?: string | null;
    // Только null: удаляет загруженный аватар. Файл загружает uploadAvatar
    avatar?: null;
};

// Ответ GET /api/v1/profile (OwnProfileResponseDto): свой профиль для формы
// настроек, нужен токен. Дата рождения есть только здесь, в публичном профиле
// её нет. Незаполненные поля приходят null. Описаны только поля, которые нужны
// форме.
export type OwnProfile = {
    uid: string;
    username: string;
    firstName: string | null;
    lastName: string | null;
    // Дата без времени в формате 'dd.mm.yyyy', например '31.12.1995'
    dateOfBirth: string | null;
    country: string | null;
    city: string | null;
    // «About me»
    aboutMe: string | null;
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
    // TODO: сделать обязательным после подтверждения backend-контракта.
    accountType?: 'PERSONAL' | 'BUSINESS';
};
