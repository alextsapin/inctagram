import assert from 'node:assert/strict';
import { test } from 'node:test';

import { getPageItems } from '../src/shared/ui/pagination/lib/getPageItems.ts';

const cases = [
    [1, -1, []],
    [1, 0, []],
    [1, 1, [1]],
    [3, 7, [1, 2, 3, 4, 5, 6, 7]],
    [1, 8, [1, 2, 3, 4, 5, 'right-dots', 8]],
    [8, 8, [1, 'left-dots', 4, 5, 6, 7, 8]],
    [1, 55, [1, 2, 3, 4, 5, 'right-dots', 55]],
    [4, 55, [1, 2, 3, 4, 5, 'right-dots', 55]],
    [5, 55, [1, 'left-dots', 4, 5, 6, 'right-dots', 55]],
    [51, 55, [1, 'left-dots', 50, 51, 52, 'right-dots', 55]],
    [52, 55, [1, 'left-dots', 51, 52, 53, 54, 55]],
    [55, 55, [1, 'left-dots', 51, 52, 53, 54, 55]],
    [0, 55, [1, 2, 3, 4, 5, 'right-dots', 55]],
    [56, 55, [1, 'left-dots', 51, 52, 53, 54, 55]],
];

cases.forEach(([page, pagesCount, expected]) => {
    test(`getPageItems(${page}, ${pagesCount})`, () => {
        assert.deepEqual(getPageItems(page, pagesCount), expected);
    });
});

test('each page is visible among at most seven unique items, including ellipsis IDs', () => {
    const pagesCount = 1000;

    for (let page = 1; page <= pagesCount; page += 1) {
        const items = getPageItems(page, pagesCount);

        assert.ok(items.includes(page), `Missing current page ${page}`);
        assert.ok(items.length <= 7, `Too many items on page ${page}`);
        assert.equal(new Set(items).size, items.length, `Duplicate item on page ${page}`);
    }
});
