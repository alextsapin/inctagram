import Country from 'country-state-city/lib/country';

import type { SelectOption } from '@/shared/ui/select';

import { cityOption, countryOption } from './locationOptions';

const countries = Country.getAllCountries();

const getCountryName = (country: (typeof countries)[number]): string =>
    // Сохраняем старое значение профиля и контракт API для России.
    country.isoCode === 'RU' ? 'Russia' : country.name;

const codes = new Map(
    countries.map(country => [getCountryName(country), country.isoCode]),
);

export const getCountryCode = (name: string): string | undefined => codes.get(name);

export const COUNTRY_OPTIONS: SelectOption[] = countries.map(country =>
    countryOption(country.isoCode, getCountryName(country)),
);

export const withSavedValue = (
    options: SelectOption[],
    value: string,
    cityCountryIso?: string,
): SelectOption[] => {
    if (!value || options.some(option => option.value === value)) return options;

    const saved = cityCountryIso
        ? cityOption(cityCountryIso, value)
        : { value, label: value };
    const index = options.findIndex(
        option => option.label.localeCompare(saved.label, 'en') > 0,
    );
    const result = [...options];

    result.splice(index < 0 ? options.length : index, 0, saved);

    return result;
};

export const getCityOptions = async (iso: string): Promise<SelectOption[]> => {
    const response = await fetch(`/api/cities/${iso}`);

    if (!response.ok) throw new Error('Failed to load cities');

    const names: string[] = await response.json();

    return names.map(name => cityOption(iso, name));
};
