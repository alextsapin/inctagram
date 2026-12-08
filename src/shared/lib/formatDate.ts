import { format } from 'date-fns';
// Форматирует дату в фиксированный, красивый вид.
// Вход: "2021-07-03T12:00:00Z"
// Выход: "July 3, 2021"
export const formatAbsoluteDate = (isoString: string): string => {
    return format(new Date(isoString), 'MMMM d, yyyy');
};

// Форматирует дату в числовой вид dd.MM.yyyy.
// Вход: "2021-07-03T12:00:00Z"
// Выход: "03.07.2021"
// Используется в истории платежей и текущей подписке.
export const formatNumericDate = (isoString: string): string => {
    return format(new Date(isoString), 'dd.MM.yyyy');
};
