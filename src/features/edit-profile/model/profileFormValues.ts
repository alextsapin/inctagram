import { format, parseISO } from 'date-fns';

import type { OwnProfile, UpdateProfileDto } from '@/entities/profile';

import type { EditProfileValues } from './types';

// Формат даты в API: только день, без времени
const API_DATE_FORMAT = 'yyyy-MM-dd';

// Пустая строка в форме — «поле не заполнено». На сервер такое поле уходит как
// null: по контракту null очищает поле
const emptyToNull = (value: string): string | null => (value === '' ? null : value);

// Профиль с сервера → значения формы. В форме нет null: пустое поле — это ''.
// parseISO читает '1995-12-31' как полночь по местному времени, поэтому день
// не сдвигается (new Date('1995-12-31') взял бы полночь по UTC)
export const toFormValues = (profile: OwnProfile): EditProfileValues => ({
    username: profile.username,
    firstName: profile.firstName ?? '',
    lastName: profile.lastName ?? '',
    dateOfBirth: profile.dateOfBirth ? parseISO(profile.dateOfBirth) : undefined,
    country: profile.country ?? '',
    city: profile.city ?? '',
    aboutMe: profile.description ?? '',
});

// Значения формы → тело PUT /api/v1/profile. Только изменённые поля: так
// договорились с бэкендом, поля, которого нет в запросе, он не меняет.
// Сравниваем уже в виде для сервера (дата строкой, пустое поле — null), поэтому
// если поле поменяли и вернули прежнее значение, оно не уйдёт.
// format, а не toISOString(): toISOString переводит дату в UTC, и в наших
// часовых поясах на сервер ушёл бы предыдущий день
export const toUpdateProfileDto = (
    values: EditProfileValues,
    profile: OwnProfile,
): UpdateProfileDto => {
    const dto: UpdateProfileDto = {};

    const dateOfBirth = values.dateOfBirth
        ? format(values.dateOfBirth, API_DATE_FORMAT)
        : null;
    const country = emptyToNull(values.country);
    const city = emptyToNull(values.city);
    const description = emptyToNull(values.aboutMe);

    if (values.username !== profile.username) dto.username = values.username;
    if (values.firstName !== profile.firstName) dto.firstName = values.firstName;
    if (values.lastName !== profile.lastName) dto.lastName = values.lastName;
    if (dateOfBirth !== profile.dateOfBirth) dto.dateOfBirth = dateOfBirth;
    if (country !== profile.country) dto.country = country;
    if (city !== profile.city) dto.city = city;
    if (description !== profile.description) dto.description = description;

    return dto;
};

// Имя поля в ошибке бэкенда → имя поля формы. About me на бэкенде — description.
// Здесь только поля, под которыми форма показывает текст ошибки. Под страной и
// городом места для текста нет, а под датой всегда стоит ссылка Privacy Policy
// для ошибки возраста, поэтому их ошибки показываем в Alert
const API_FIELD_TO_FORM_FIELD: Record<string, keyof EditProfileValues> = {
    username: 'username',
    firstName: 'firstName',
    lastName: 'lastName',
    description: 'aboutMe',
};

// undefined — ошибку не к чему привязать под полем, покажем её в Alert
export const toFormField = (apiField: string): keyof EditProfileValues | undefined =>
    API_FIELD_TO_FORM_FIELD[apiField];
