import { format, parse } from 'date-fns';

import type { OwnProfile, UpdateProfileDto } from '@/entities/profile';

import type { EditProfileValues } from './types';

// Формат даты в API: день.месяц.год, например 31.12.1995
const API_DATE_FORMAT = 'dd.MM.yyyy';

// Пустая строка в форме — «поле не заполнено». На сервер такое поле уходит как
// null: null очищает поле
const emptyToNull = (value: string): string | null => (value === '' ? null : value);

// Профиль с сервера → значения формы. В форме нет null: пустое поле — это ''.
// parse читает '31.12.1995' как полночь по местному времени, поэтому день
// не сдвигается
export const toFormValues = (profile: OwnProfile): EditProfileValues => ({
    username: profile.username,
    firstName: profile.firstName ?? '',
    lastName: profile.lastName ?? '',
    dateOfBirth: profile.dateOfBirth
        ? parse(profile.dateOfBirth, API_DATE_FORMAT, new Date())
        : null,
    country: profile.country ?? '',
    city: profile.city ?? '',
    aboutMe: profile.aboutMe ?? '',
});

// Значения формы → тело PUT /api/v1/profile. Только изменённые поля: так
// договорились с бэкендом, поля, которого нет в запросе, он не меняет.
// Сравниваем уже в виде для сервера (дата строкой, пустое текстовое поле — null),
// поэтому если поле поменяли и вернули прежнее значение, оно не уйдёт.
// format, а не toISOString(): toISOString переводит дату в UTC, и в наших
// часовых поясах на сервер ушёл бы предыдущий день
export const toUpdateProfileDto = (
    values: EditProfileValues,
    profile: OwnProfile,
): UpdateProfileDto => {
    const dto: UpdateProfileDto = {};

    const dateOfBirth = values.dateOfBirth
        ? format(values.dateOfBirth, API_DATE_FORMAT)
        : undefined;
    const country = emptyToNull(values.country);
    const city = emptyToNull(values.city);
    const aboutMe = emptyToNull(values.aboutMe);

    if (values.username !== profile.username) dto.username = values.username;
    if (values.firstName !== profile.firstName) dto.firstName = values.firstName;
    if (values.lastName !== profile.lastName) dto.lastName = values.lastName;
    // Пустую дату не отправляем: стереть сохранённую дату бэкенд не даёт,
    // форма это тоже не пропустит (см. getDateOfBirthRules)
    if (dateOfBirth && dateOfBirth !== profile.dateOfBirth) dto.dateOfBirth = dateOfBirth;
    if (country !== profile.country) dto.country = country;
    if (city !== profile.city) dto.city = city;
    if (aboutMe !== profile.aboutMe) dto.aboutMe = aboutMe;

    return dto;
};

// Имя поля в ошибке бэкенда → имя поля формы.
// Здесь только поля, под которыми форма показывает текст ошибки. Под страной и
// городом места для текста нет, а под датой показываем только свои проверки
// (обязательность и возраст), поэтому ошибки этих полей от бэкенда — в Alert.
// description — старое имя aboutMe на бэкенде, ошибка может прийти с ним
const API_FIELD_TO_FORM_FIELD: Record<string, keyof EditProfileValues> = {
    username: 'username',
    firstName: 'firstName',
    lastName: 'lastName',
    aboutMe: 'aboutMe',
    description: 'aboutMe',
};

// undefined — ошибку не к чему привязать под полем, покажем её в Alert
export const toFormField = (apiField: string): keyof EditProfileValues | undefined =>
    API_FIELD_TO_FORM_FIELD[apiField];
