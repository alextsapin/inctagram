import type { SelectOption } from '@/shared/ui/select';

// Меняем только подписи. Исходные названия остаются значениями формы и API.
const countryLabels = new Map([
    ['BY', 'Belorussia'],
    ['MD', 'Moldavia'],
    ['KG', 'Kirgiziya'],
]);

export const countryOption = (iso: string, value: string): SelectOption => ({
    value,
    label: countryLabels.get(iso) ?? value,
});

export const cityOption = (iso: string, value: string): SelectOption => {
    if (iso === 'KZ' && value === 'Almaty') return { value, label: 'Alma-Ata' };
    if (iso === 'EE' && value === 'Tallinn') return { value, label: 'Tallin' };

    return { value, label: value };
};
