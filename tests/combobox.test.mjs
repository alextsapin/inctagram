import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createElement } from 'react';

import { renderToStaticMarkup } from 'react-dom/server';

import { loadSharedUi } from './load-shared-ui.mjs';

const {
    modules: [{ filterOptions }, { Options }],
} = await loadSharedUi('combobox/lib/filterOptions.ts', 'combobox/ui/Options.tsx');
const makeOptions = names =>
    Object.freeze(names.map(label => Object.freeze({ label, value: label })));
const labels = (query, names) =>
    filterOptions(makeOptions(names), query).map(option => option.label);

test('empty search preserves the complete source', () => {
    const options = makeOptions(['Belarus', 'Russia']);

    assert.equal(filterOptions(options, ''), options);
    assert.equal(filterOptions(options, '   '), options);
    assert.deepEqual(filterOptions([], 'abc'), []);
});

test('ru excludes internal matches in country names', () => {
    const countries = ['Russia', 'Aruba', 'Belarus', 'Brunei', 'Burundi', 'Cyprus'];

    assert.deepEqual(labels('ru', countries), ['Russia']);
    assert.deepEqual(labels('  RuS  ', countries), ['Russia']);
    assert.deepEqual(labels('unknown', countries), []);
    assert.deepEqual(labels('grad', ['Kaliningrad']), []);
});

test('second and third words can start a match', () => {
    assert.deepEqual(labels('king', ['United Kingdom']), ['United Kingdom']);
    assert.deepEqual(labels('emi', ['United Arab Emirates']), ['United Arab Emirates']);
});

test('multi-word prefixes ignore repeated whitespace in either string', () => {
    assert.deepEqual(labels(' new   yo ', ['New York', 'Newark']), ['New York']);
    assert.deepEqual(labels('arab em', ['United Arab  Emirates']), [
        'United Arab  Emirates',
    ]);
});

test('Unicode letters and combining marks continue words, punctuation separates them', () => {
    const names = ['Санкт-Петербург', 'Петергоф', 'Новый/Петербург'];

    assert.deepEqual(labels('петер', names), [names[1], names[0], names[2]]);
    assert.deepEqual(labels('бург', names), []);
    assert.deepEqual(labels('lan', ['Élan', 'E\u0301lan']), []);
    assert.deepEqual(labels('au', ['Port-au-Prince']), ['Port-au-Prince']);
});

test('exact, initial and later matches are stable and never duplicate an option', () => {
    const options = makeOptions([
        'New York',
        'West York',
        'York York',
        'Yorkshire',
        'York',
    ]);

    assert.deepEqual(filterOptions(options, 'york'), [
        options[4],
        options[2],
        options[3],
        options[0],
        options[1],
    ]);
    assert.deepEqual(
        options.map(option => option.label),
        ['New York', 'West York', 'York York', 'Yorkshire', 'York'],
    );
});

test('special characters are literal and only labels are searchable', () => {
    assert.deepEqual(labels('[a]+', ['St. [A]+']), ['St. [A]+']);
    assert.deepEqual(labels('.*', ['Russia']), []);
    assert.deepEqual(filterOptions([{ value: 'RU', label: 'Example' }], 'ru'), []);
});

test('highlight uses the first valid prefix and preserves original text', () => {
    const query = ' ru   ne ';
    const options = filterOptions(makeOptions(['Peru New', 'Peru New Ru  New']), query);
    const html = renderToStaticMarkup(
        createElement(Options, {
            id: 'list',
            options,
            query,
            value: '',
            active: 0,
            choose: () => {},
        }),
    );

    assert.equal(options.length, 1);
    assert.ok(html.includes('<span>Peru New <mark>Ru  Ne</mark>w</span>'));
});
