const KILOBYTE = 1024;
const MEGABYTE = KILOBYTE * KILOBYTE;

// Форматы фото по умолчанию: посты и всё, что не передало свой список
export const ALLOWED_PHOTO_TYPES = ['image/png', 'image/jpeg'];

// У аватара и у постов разный лимит размера и разные тексты ошибок,
// поэтому их передаёт тот, кто вызывает проверку.
// allowedTypes необязателен: без него используется ALLOWED_PHOTO_TYPES
export type PhotoRules = {
    maxSizeMb: number;
    formatError: string; // текст, если формат файла не разрешён
    sizeError: string; // текст, если файл не меньше лимита
    allowedTypes?: string[]; // MIME-типы, которые принимаем; по умолчанию ALLOWED_PHOTO_TYPES
};

// Проверяет выбранный файл. Возвращает текст ошибки или null, если файл подходит.
// accept у <input> только подсказывает браузеру, какие файлы показать:
// в окне выбора можно переключиться на «Все файлы», поэтому проверяем ещё раз здесь
export const validatePhoto = (file: File, rules: PhotoRules): string | null => {
    const allowedTypes = rules.allowedTypes ?? ALLOWED_PHOTO_TYPES;

    if (!allowedTypes.includes(file.type)) {
        return rules.formatError;
    }

    // Файл должен быть строго меньше лимита, как в текстах ошибок: «less than 1 Mb»
    if (file.size >= rules.maxSizeMb * MEGABYTE) {
        return rules.sizeError;
    }

    return null;
};
