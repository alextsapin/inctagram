import assert from 'node:assert/strict';
import { test } from 'node:test';

import { loadSharedUi } from './load-shared-ui.mjs';

const {
    modules: [{ filterOptions }],
} = await loadSharedUi('combobox/lib/filterOptions.ts');
const options = Object.freeze(
    ['Belarus', 'Cyprus', 'Russia', 'Rust', 'St. [A]+'].map(label =>
        Object.freeze({ label, value: label }),
    ),
);
const labels = text => filterOptions(options, text).map(option => option.label);

test('empty search preserves the complete source', () => {
    assert.equal(filterOptions(options, '   '), options);
    assert.deepEqual(filterOptions([], 'abc'), []);
});

test('trim and case folding preserve order within prefix and substring matches', () => {
    assert.deepEqual(labels('  RuS  '), ['Russia', 'Rust', 'Belarus', 'Cyprus']);
    assert.deepEqual(labels('yPr'), ['Cyprus']);
    assert.deepEqual(labels('unknown'), []);
});

test('special characters are literal and only labels are searchable', () => {
    assert.deepEqual(labels('[a]+'), ['St. [A]+']);
    assert.deepEqual(labels('.*'), []);
    assert.deepEqual(filterOptions([{ value: 'RU', label: 'Example' }], 'ru'), []);
});
