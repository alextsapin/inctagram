import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
    cityOption,
    countryOption,
} from '../src/features/edit-profile/model/locationOptions.ts';
import { filterOptions } from '../src/shared/ui/combobox/lib/filterOptions.ts';

test('country labels change without changing profile values', () => {
    const countries = [
        countryOption('BY', 'Belarus'),
        countryOption('MD', 'Moldova'),
        countryOption('KG', 'Kyrgyzstan'),
        countryOption('RU', 'Russia'),
    ];

    assert.deepEqual(countries, [
        { value: 'Belarus', label: 'Belorussia' },
        { value: 'Moldova', label: 'Moldavia' },
        { value: 'Kyrgyzstan', label: 'Kirgiziya' },
        { value: 'Russia', label: 'Russia' },
    ]);
    assert.deepEqual(filterOptions(countries, 'belor'), [countries[0]]);
    assert.deepEqual(filterOptions(countries, 'molda'), [countries[1]]);
    assert.deepEqual(filterOptions(countries, 'kirg'), [countries[2]]);
    assert.deepEqual(filterOptions(countries, 'rus'), [countries[3]]);
});

test('city labels support word-prefix search and retain the original value', () => {
    const almaAta = cityOption('KZ', 'Almaty');
    const tallin = cityOption('EE', 'Tallinn');

    assert.deepEqual(almaAta, { value: 'Almaty', label: 'Alma-Ata' });
    assert.deepEqual(tallin, { value: 'Tallinn', label: 'Tallin' });
    assert.deepEqual(filterOptions([almaAta], 'ata'), [almaAta]);
    assert.deepEqual(filterOptions([tallin], 'Tallin'), [tallin]);
});

test('city overrides are scoped to a specific country and full name', () => {
    assert.equal(cityOption('EE', 'Almaty').label, 'Almaty');
    assert.equal(cityOption('KZ', 'Tallinn').label, 'Tallinn');
    assert.equal(cityOption('KZ', 'Almaty Region').label, 'Almaty Region');
    assert.equal(cityOption('EE', 'Tartu').label, 'Tartu');
});
