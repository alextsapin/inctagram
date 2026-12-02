import { isAxiosError } from 'axios';

// Коды ответов — из Swagger, PUT /api/v1/profile
const BAD_REQUEST = 400;
const FORBIDDEN = 403;
const CONFLICT = 409;

const DEFAULT_ERROR_MESSAGE = 'Something went wrong. Please try again later';
// Текст из ТЗ для формы General Information: «Error!» Alert дописывает сам
const SERVER_UNAVAILABLE_MESSAGE = 'Server is not available!';
const INVALID_VALUE_MESSAGE = 'Invalid value';
const EMAIL_NOT_CONFIRMED_MESSAGE =
    'Your email is not confirmed. Please check your email';
const USERNAME_TAKEN_MESSAGE = 'This username is already taken';

// ErrorsMessagesDto / FieldErrorDto из Swagger: 400 приходит списком ошибок полей.
type FieldErrorDto = { message: string; field: string };
type ErrorsMessagesDto = { errorsMessages: FieldErrorDto[] };

export type ProfileError = {
    field?: string;
    message: string;
};

// Приводит ошибку axios к понятному виду. Для 400 возвращает по элементу на
// каждое невалидное поле, чтобы форма разложила их по своим полям. Текст от
// сервера не используем (см. docs/api.md): те же правила форма проверяет до
// отправки, поэтому 400 встретится редко, и общего текста достаточно.
// Для 403, 409 и остальных — одну общую ошибку (409 привязан к полю username).
export const normalizeProfileError = (error: unknown): ProfileError[] => {
    if (!isAxiosError(error)) {
        return [{ message: SERVER_UNAVAILABLE_MESSAGE }];
    }

    const status = error.response?.status;

    if (status === BAD_REQUEST) {
        const data = error.response?.data as ErrorsMessagesDto | undefined;
        const fieldErrors = data?.errorsMessages ?? [];

        if (fieldErrors.length > 0) {
            return fieldErrors.map(({ field }) => ({
                field,
                message: INVALID_VALUE_MESSAGE,
            }));
        }

        return [{ message: SERVER_UNAVAILABLE_MESSAGE }];
    }

    if (status === FORBIDDEN) {
        return [{ message: EMAIL_NOT_CONFIRMED_MESSAGE }];
    }

    if (status === CONFLICT) {
        return [{ field: 'username', message: USERNAME_TAKEN_MESSAGE }];
    }

    return [{ message: SERVER_UNAVAILABLE_MESSAGE }];
};

// Коды ответов — из финального контракта бэкенда от 27-28.11.2026
// (PUT /api/v1/profile/avatar).
const PAYLOAD_TOO_LARGE = 413;

const AVATAR_TOO_LARGE_MESSAGE = 'Photo size must be less than 1 MB!';

// Текст ошибки формата. Один и тот же для клиентской проверки в AddPhotoModal
// (AVATAR_PHOTO_RULES.formatError) и для серверного 400: бэкенд проверяет
// формат по содержимому файла, поэтому причина та же.
export const AVATAR_FORMAT_ERROR_MESSAGE =
    'The format of the uploaded photo must be PNG and JPEG';

// Приводит ошибку загрузки аватара к одной строке. В отличие от
// normalizeProfileError, полей у этой формы нет: раскладывать ошибку по
// полям некуда, поэтому возвращаем текст.
export const normalizeAvatarUploadError = (error: unknown): string => {
    if (!isAxiosError(error)) {
        return DEFAULT_ERROR_MESSAGE;
    }

    const status = error.response?.status;

    // 400 — файла нет, он пустой или формат неверный (проверка по содержимому).
    // Тело: { errorsMessages: [{ message, field: 'avatar' }] }
    if (status === BAD_REQUEST) {
        return AVATAR_FORMAT_ERROR_MESSAGE;
    }

    // 413 — файл больше лимита
    if (status === PAYLOAD_TOO_LARGE) {
        return AVATAR_TOO_LARGE_MESSAGE;
    }

    // 403 — почта не подтверждена
    if (status === FORBIDDEN) {
        return EMAIL_NOT_CONFIRMED_MESSAGE;
    }

    return DEFAULT_ERROR_MESSAGE;
};
