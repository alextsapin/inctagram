import assert from 'node:assert/strict';
import { test } from 'node:test';

import { loadSharedUi } from './load-shared-ui.mjs';

const {
    modules: [{ yearPage, displayMonth, moveMonth }],
} = await loadSharedUi('date-picker/lib/calendarNavigation.ts');

test('twelve years ending this year without a selected date', () => {
    const year = new Date().getFullYear();

    assert.deepEqual(
        yearPage(year),
        Array.from({ length: 12 }, (_, i) => year - 11 + i),
    );
});

test('previous and next pages cover every year once, including future years', () => {
    const pages = [1990, 2002, 2014, 2026, 2038].map(year => yearPage(year, 2026));
    const years = pages.flat();

    assert.equal(new Set(years).size, 60);
    assert.deepEqual(
        years,
        Array.from({ length: 60 }, (_, i) => 1979 + i),
    );
    years.forEach((year, i) =>
        assert.deepEqual(yearPage(year, 2026), pages[Math.floor(i / 12)]),
    );
});

test('the same displayed year moves to a new page at New Year', () => {
    assert.equal(yearPage(2025, 2025).at(-1), 2025);
    assert.equal(yearPage(2025, 2026).at(-1), 2026);
});

[
    [2023, 11, 31, 1, 2024, 0],
    [2024, 0, 1, -1, 2023, 11],
    [2023, 0, 31, 1, 2023, 1],
    [2024, 0, 31, 1, 2024, 1],
    [2024, 2, 31, 1, 2024, 3],
    [2024, 7, 31, 1, 2024, 8],
].forEach(([year, month, day, offset, targetYear, targetMonth]) => {
    test(`local month navigation from ${day}/${month + 1}/${year} by ${offset}`, () => {
        const date = new Date(year, month, day, 15);
        const expected = new Date(targetYear, targetMonth, 1);

        assert.deepEqual(moveMonth(date, offset), expected);
        assert.deepEqual(displayMonth(date, targetYear, targetMonth), expected);
        assert.deepEqual(date, new Date(year, month, day, 15));
    });
});

test('year selection preserves February and does not change the leap day', () => {
    const date = new Date(2024, 1, 29);

    assert.deepEqual(displayMonth(date, 2023), new Date(2023, 1, 1));
    assert.deepEqual(displayMonth(date, 2028), new Date(2028, 1, 1));
    assert.deepEqual(date, new Date(2024, 1, 29));
});
