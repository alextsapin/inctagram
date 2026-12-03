import type { SelectOption } from '@/shared/ui/select';

// Временный список: в API пока нет справочника стран и городов.
// Когда он появится, эти массивы заменим на запрос через useQuery.
// value совпадает с названием: по контракту бэкенд хранит название страны
// и города ("Belarus", "Minsk"), а значение из списка уходит на сервер как есть
export const COUNTRY_OPTIONS: SelectOption[] = [
    { value: 'Belarus', label: 'Belarus' },
    { value: 'Kazakhstan', label: 'Kazakhstan' },
    { value: 'Russia', label: 'Russia' },
    { value: 'Ukraine', label: 'Ukraine' },
];

// Города лежат по ключу страны (value из COUNTRY_OPTIONS)
export const CITY_OPTIONS: Record<string, SelectOption[]> = {
    Belarus: [
        { value: 'Minsk', label: 'Minsk' },
        { value: 'Gomel', label: 'Gomel' },
        { value: 'Brest', label: 'Brest' },
    ],
    Kazakhstan: [
        { value: 'Almaty', label: 'Almaty' },
        { value: 'Astana', label: 'Astana' },
    ],
    Russia: [
        { value: 'Moscow', label: 'Moscow' },
        { value: 'Saint Petersburg', label: 'Saint Petersburg' },
        { value: 'Kazan', label: 'Kazan' },
    ],
    Ukraine: [
        { value: 'Kyiv', label: 'Kyiv' },
        { value: 'Lviv', label: 'Lviv' },
        { value: 'Odesa', label: 'Odesa' },
    ],
};
