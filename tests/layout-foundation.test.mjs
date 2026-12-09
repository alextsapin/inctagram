import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
    existsSync,
    mkdtempSync,
    readFileSync,
    rmdirSync,
    unlinkSync,
    writeFileSync,
} from 'node:fs';
import { registerHooks } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { createElement } from 'react';

import { renderToStaticMarkup } from 'react-dom/server';
import * as sass from 'sass';
import ts from 'typescript';

import { verifyLayout } from './verify-layout-in-browser.mjs';

const src = new URL('../src/', import.meta.url);
const sharedUi = new URL('shared/ui/', src);
const stylesheets = [];
const sassOptions = {
    importers: [
        {
            findFileUrl: specifier =>
                specifier.startsWith('@/') ? new URL(specifier.slice(2), src) : null,
        },
    ],
};

// Render the production components with their Sass in the isolated browser fixture.
const hooks = registerHooks({
    resolve(specifier, context, nextResolve) {
        if (context.parentURL?.startsWith(sharedUi.href) && specifier.startsWith('.')) {
            const resolved = new URL(specifier, context.parentURL);
            const source = ['.ts', '.tsx']
                .map(extension => new URL(resolved.href + extension))
                .find(file => existsSync(file));

            if (source) return { url: source.href, shortCircuit: true };
        }

        return nextResolve(specifier, context);
    },
    load(url, context, nextLoad) {
        if (!url.startsWith(sharedUi.href)) return nextLoad(url, context);

        const file = new URL(url);

        if (url.endsWith('.module.scss')) {
            const { css } = sass.compile(fileURLToPath(file), sassOptions);
            const classes = Object.fromEntries(
                Array.from(css.matchAll(/\.([a-z][\w-]*)\s*\{/g), ([, name]) => [
                    name,
                    name,
                ]),
            );

            stylesheets.push(css);

            return {
                format: 'module',
                source: `export default ${JSON.stringify(classes)};`,
                shortCircuit: true,
            };
        }

        const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
            fileName: fileURLToPath(file),
            compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext },
        });

        return { format: 'module', source: outputText, shortCircuit: true };
    },
});

const { breakpoints } = await import(new URL('grid/model/types.ts', sharedUi));
const { getResponsiveStyles } = await import(
    new URL('grid/lib/getResponsiveStyles.ts', sharedUi)
);
const { Container } = await import(new URL('container/index.ts', sharedUi));
const { Grid, GridItem } = await import(new URL('grid/index.ts', sharedUi));

hooks.deregister();

test('Sass and TypeScript declare the same breakpoints in order', () => {
    const { css } = sass.compileString(
        `
        @use 'sass:map';
        @use '@/shared/styles/breakpoints' as *;

        .breakpoints {
            @each $name in map.keys($breakpoints) {
                --#{$name}: #{map.get($breakpoints, $name)};
            }
        }
    `,
        sassOptions,
    );
    const names = Array.from(css.matchAll(/--([\w-]+):/g), ([, name]) => name);

    assert.deepEqual(names, breakpoints);
});

test('the Sass mixin rejects unknown breakpoints', () => {
    assert.throws(
        () =>
            sass.compileString(
                `
            @use '@/shared/styles/breakpoints' as *;
            .example { @include breakpoint(xxl) { display: grid; } }
        `,
                sassOptions,
            ),
        /Unknown breakpoint "xxl"/,
    );
});

test('scalar, sparse and omitted grid props produce the expected overrides', () => {
    assert.deepEqual(getResponsiveStyles('columns', 4), { '--grid-columns-xs': 4 });
    assert.deepEqual(getResponsiveStyles('columns'), {});
    assert.deepEqual(getResponsiveStyles('span', {}), {});
    assert.deepEqual(getResponsiveStyles('gap', { sm: 2.5, lg: 0 }), {
        '--grid-gap-sm': '2.5px',
        '--grid-gap-lg': '0px',
    });
    assert.deepEqual(getResponsiveStyles('row-span', { md: 2 }), {
        '--grid-row-span-md': 2,
    });
});

test('invalid overrides are ignored so that CSS uses the previous value', () => {
    const invalidNumbers = [0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1];

    ['columns', 'span', 'row-span'].forEach(property => {
        invalidNumbers.forEach(value => {
            assert.deepEqual(getResponsiveStyles(property, value), {});
        });
    });

    assert.deepEqual(
        getResponsiveStyles('gap', { xs: 8, sm: -1, md: NaN, lg: Infinity, xxl: 24 }),
        {
            '--grid-gap-xs': '8px',
        },
    );
    assert.deepEqual(getResponsiveStyles('span', { xs: 2, sm: 0, lg: 4 }), {
        '--grid-span-xs': 2,
        '--grid-span-lg': 4,
    });
});

const browser = process.env.LAYOUT_CHROMIUM_PATH;

test(
    'layout geometry in Chromium',
    { skip: !browser && 'set LAYOUT_CHROMIUM_PATH to run' },
    t => {
        const h = createElement;
        const html = renderToStaticMarkup(
            h(
                Container,
                { className: 'fixture' },
                h(Container, { className: 'without-padding', mobilePadding: false }),
                h(
                    Grid,
                    { className: 'defaults' },
                    h(GridItem, { className: 'default-item' }),
                    h(GridItem),
                ),
                h(
                    Grid,
                    {
                        className: 'responsive',
                        columns: { sm: 4, md: 8, lg: 12, xl: 6 },
                        gap: { xs: 8, sm: -1, md: 0, lg: 20, xl: 12 },
                    },
                    h(
                        GridItem,
                        {
                            className: 'primary',
                            span: { xs: 16, sm: 2, md: 0, lg: 3 },
                            rowSpan: { sm: 2, xl: 3 },
                        },
                        h(
                            Grid,
                            { className: 'nested', columns: { xl: 3 }, gap: { md: 5 } },
                            h(GridItem, { className: 'nested-item', span: 16 }),
                        ),
                    ),
                    h(GridItem, { className: 'first-probe' }),
                    h(GridItem, { className: 'second-probe' }),
                ),
                h(
                    Grid,
                    { className: 'narrow-parent', columns: 1 },
                    h(
                        GridItem,
                        null,
                        h(
                            Grid,
                            { className: 'narrow' },
                            ...Array.from({ length: 12 }, (_, key) =>
                                h(GridItem, { key }, h('div', { className: 'marker' })),
                            ),
                        ),
                    ),
                ),
            ),
        );
        const fixture = `<!doctype html><style>
        body { margin: 0; }
        .responsive { grid-auto-rows: 12px; }
        .narrow-parent { width: 70px; }
        .marker { width: 1px; height: 1px; }
        ${stylesheets.join('\n')}
    </style>${html}`;
        const fixtureLiteral = JSON.stringify(fixture).replaceAll('<', '\\u003c');
        const dir = mkdtempSync(join(tmpdir(), 'inctagram-layout-test-'));
        const entry = join(dir, 'index.html');

        t.after(() => {
            unlinkSync(entry);
            rmdirSync(dir);
        });
        writeFileSync(
            entry,
            `<!doctype html><output id="result">pending</output><script>
        const frame = document.createElement('iframe');
        frame.style.border = '0';
        frame.addEventListener('load', () => {
            const result = document.getElementById('result');
            try {
                (${verifyLayout.toString()})(frame);
                result.textContent = 'passed';
            } catch (error) {
                result.textContent = error.message;
            }
        }, { once: true });
        frame.srcdoc = ${fixtureLiteral};
        document.body.append(frame);
    </script>`,
        );

        const result = spawnSync(
            browser,
            [
                '--headless',
                '--disable-gpu',
                '--disable-background-networking',
                '--dump-dom',
                '--virtual-time-budget=3000',
                pathToFileURL(entry).href,
            ],
            { encoding: 'utf8', timeout: 20000, windowsHide: true },
        );

        assert.ifError(result.error);
        assert.equal(result.status, 0, result.stderr);
        assert.equal(
            result.stdout.match(/<output id="result">([^<]*)<\/output>/)?.[1],
            'passed',
        );
    },
);
