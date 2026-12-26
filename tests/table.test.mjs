import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { createElement as h } from 'react';

import { renderToStaticMarkup } from 'react-dom/server';
import * as sass from 'sass';

import { loadSharedUi, sassOptions } from './load-shared-ui.mjs';
import { runNavigationInChromium } from './run-navigation-in-chromium.mjs';

const {
    modules: [{ Table }, { Skeleton }],
    stylesheets,
} = await loadSharedUi('table/index.ts', 'skeleton/index.ts');

const columns = [
    {
        key: 'contact',
        title: h('strong', null, 'Email'),
        width: 240,
        render: row => row.email,
    },
    { key: 'id', title: 'ID', width: '40%', align: 'center', render: row => row.id },
    {
        key: 'total',
        title: 'Order total',
        width: '220px',
        align: 'right',
        render: row => row.price * row.quantity,
    },
];
const rows = [
    { id: 'order-1', email: 'alex@example.com', price: 10, quantity: 3 },
    { id: 'order-2', email: 'anna@example.com', price: 15, quantity: 4 },
];
const render = props =>
    renderToStaticMarkup(h(Table, { columns, rows, getRowKey: row => row.id, ...props }));

test('Table renders JSX headers and rows with string or numeric keys without optional props', t => {
    const getRowKey = t.mock.fn(row => row.id);
    const html = render({ getRowKey });

    assert.match(html, /<table [^>]*aria-busy="false"/);
    assert.equal(html.match(/<th [^>]*scope="col"/g).length, columns.length);
    assert.match(html, /<strong>Email<\/strong>/);
    const cells = Array.from(html.matchAll(/<td[^>]*>(.*?)<\/td>/g), match => match[1]);

    assert.deepEqual(cells, [
        'alex@example.com',
        'order-1',
        '30',
        'anna@example.com',
        'order-2',
        '60',
    ]);
    const numeric = render({ getRowKey, rows: [{ ...rows[0], id: 0 }] });

    assert.match(numeric, /<td[^>]*>0<\/td>/);
    assert.deepEqual(
        getRowKey.mock.calls.map(call => call.result),
        ['order-1', 'order-2', 0],
    );
});

test('Table spans all columns for default, custom text and JSX empty states', () => {
    const empty = render({ rows: [] });

    assert.match(empty, /aria-busy="false"/);
    assert.match(
        empty,
        /<tbody><tr><td [^>]*colspan="3"[^>]*>No data<\/td><\/tr><\/tbody>/i,
    );
    assert.match(
        render({ rows: [], emptyText: 'No payment history' }),
        />No payment history<\/td>/,
    );
    assert.match(
        render({ rows: [], emptyText: h('em', null, 'No orders') }),
        /<em>No orders<\/em>/,
    );
    assert.doesNotMatch(render({ rows: [], emptyText: null }), /No data/);
});

test('loading takes precedence over empty and populated rows, with five hidden rows of Skeletons', () => {
    const skeleton = renderToStaticMarkup(h(Skeleton, { height: 16 }));

    [[], rows].forEach(data => {
        const html = render({ rows: data, isLoading: true, getRowKey: assert.fail });
        const loadingRows = html.match(/<tr [^>]*aria-hidden="true"[^>]*>.*?<\/tr>/g);

        assert.match(html, /aria-busy="true"/);
        assert.doesNotMatch(html, /No data|example.com/);
        assert.equal(loadingRows.length, 5);
        loadingRows.forEach(row => {
            const cells = row.match(/<td[^>]*>.*?<\/td>/g);

            assert.equal(cells.length, columns.length);
            cells.forEach(cell => assert.ok(cell.includes(skeleton)));
        });
    });
});

const browser = process.env.LAYOUT_CHROMIUM_PATH;

test(
    'Table column alignment, skeleton geometry, reduced motion and local scrolling in Chromium',
    { skip: !browser && 'set LAYOUT_CHROMIUM_PATH' },
    async t => {
        const { send, evaluate } = await runNavigationInChromium(t, browser);
        const resize = width =>
            send('Emulation.setDeviceMetricsOverride', {
                width,
                height: 900,
                deviceScaleFactor: 1,
                mobile: false,
            });
        const { css } = sass.compile(
            fileURLToPath(new URL('../app/globals.scss', import.meta.url)),
            sassOptions,
        );
        const { frameTree } = await send('Page.getFrameTree');

        await resize(1024);
        await send('Page.setDocumentContent', {
            frameId: frameTree.frame.id,
            html: `<!doctype html><style>${css}\n${stylesheets.join('\n')}</style>
                ${render()}${render({ isLoading: true })}${render({ rows: [] })}`,
        });
        const styles = await evaluate(`[...document.querySelectorAll('tr')].map(row =>
            [...row.cells].map(cell => [cell.style.width, getComputedStyle(cell).textAlign])
        )`);
        const expected = [
            ['240px', 'left'],
            ['40%', 'center'],
            ['220px', 'right'],
        ];

        assert.deepEqual(styles.pop(), [['', 'center']]);
        styles.forEach(style => assert.deepEqual(style, expected));
        const geometry =
            await evaluate(`[...document.querySelectorAll('tbody tr[aria-hidden]')].map(row => ({
            height: row.offsetHeight,
            cells: [...row.cells].map(cell => {
                const bar = cell.querySelector('.skeleton');
                const box = bar.getBoundingClientRect();
                const bounds = cell.getBoundingClientRect();
                const left = box.left - bounds.left;
                const right = bounds.right - box.right;
                return [
                    bar.offsetWidth, bar.offsetHeight, getComputedStyle(bar).borderRadius,
                    Math.sign(left - right),
                ];
            }),
        }))`);

        assert.equal(geometry.length, 5);
        geometry.forEach(row => {
            assert.equal(row.height, 52);
            assert.deepEqual(row.cells, [
                [140, 16, '4px', -1],
                [140, 16, '4px', 0],
                [140, 16, '4px', 1],
            ]);
        });
        await send('Emulation.setEmulatedMedia', {
            features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
        });
        assert.equal(
            await evaluate(
                "getComputedStyle(document.querySelector('.skeleton')).animationName",
            ),
            'none',
        );

        await resize(320);
        assert.equal(
            await evaluate('document.documentElement.scrollWidth'),
            await evaluate('document.documentElement.getBoundingClientRect().width'),
        );
        assert.ok(
            await evaluate(`(() => {
                const wrapper = document.querySelector('table').parentElement;
                wrapper.scrollLeft = 100;
                return getComputedStyle(wrapper).overflowX === 'auto' && wrapper.scrollLeft > 0;
            })()`),
        );
    },
);
