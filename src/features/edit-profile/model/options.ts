import { Country } from 'country-state-city';

import type { SelectOption } from '@/shared/ui/select';

const countries = Country.getAllCountries();

const getCountryName = (country: (typeof countries)[number]): string =>
    // Сохраняем старое значение профиля и контракт API для России.
    country.isoCode === 'RU' ? 'Russia' : country.name;

const countriesByName = new Map<string, (typeof countries)[number]>();

countries.forEach(country => {
    countriesByName.set(getCountryName(country), country);
});

export const COUNTRY_OPTIONS: SelectOption[] = countries.map(country => {
    const name = getCountryName(country);

    return { value: name, label: name };
});

export const getCityOptions = async (countryName: string): Promise<SelectOption[]> => {
    const country = countriesByName.get(countryName);

    if (!country) {
        throw new Error(`Unknown country: ${countryName}`);
    }

    // Данные городов загружаются отдельным chunk при выборе страны,
    // а не сразу вместе с формой.
    const { City } = await import('country-state-city');
    const cities = City.getCitiesOfCountry(country.isoCode) ?? [];
    const cityNames = [...new Set(cities.map(city => city.name))];

    return cityNames
        .sort((first, second) => first.localeCompare(second))
        .map(name => ({ value: name, label: name }));
};
