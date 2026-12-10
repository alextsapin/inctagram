import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { createElement } from 'react';

import { renderToStaticMarkup } from 'react-dom/server';
import * as sass from 'sass';
import ts from 'typescript';

import { runLayoutInBrowser } from './run-layout-in-browser.mjs';
import { verifyLayout } from './verify-layout-in-browser.mjs';
import { verifyNavigation } from './verify-navigation-in-browser.mjs';
import { verifyPages } from './verify-pages-in-browser.mjs';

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

        runLayoutInBrowser(t, browser, fixture, verifyLayout);
    },
);

test(
    'navigation, skeleton, Main and dialog geometry in Chromium',
    { skip: !browser && 'set LAYOUT_CHROMIUM_PATH to run' },
    t => {
        const modulePaths = [
            'widgets/app-layout/ui/app-layout.module.scss',
            'widgets/header/ui/header.module.scss',
            'widgets/sidebar/ui/sidebar.module.scss',
            'widgets/bottom-navigation/ui/bottom-navigation.module.scss',
            'shared/ui/modal/ui/modal.module.scss',
        ];
        const navigationStyles = modulePaths.map(modulePath => {
            const { css } = sass.compile(
                fileURLToPath(new URL(modulePath, src)),
                sassOptions,
            );
            const browserCss = css.replaceAll(':global(body)', 'body');

            // The application hashes CSS module classes. Keep Sidebar items separate
            // from BottomNavigation items when both stylesheets run in the fixture.
            if (modulePath.includes('sidebar')) {
                return browserCss.replace(/\.(item|icon)(?![\w-])/g, '.sidebar-$1');
            }

            if (modulePath.includes('/modal/')) {
                return browserCss.replace(/\.(header|body)(?![\w-])/g, '.modal-$1');
            }

            return browserCss;
        });
        const fixture = `<!doctype html><style>
        body { margin: 0; }
        * { box-sizing: border-box; }
        ${stylesheets.join('\n')}
        ${navigationStyles.join('\n')}
        .content-probe { height: 40px; }
    </style>
    <div class="shell" data-app-layout="private">
        <header class="header"><div class="container inner"></div></header>
        <div class="container body">
            <nav class="sidebar" data-loaded><ul class="list"><li class="row"><a href="#main" class="sidebar-item">Feed</a></li></ul></nav>
            <div class="sidebar" role="status" data-pending style="display:none">
                <div class="list"><div class="sidebar-item"><span class="sidebar-icon">■</span><span class="label-skeleton">Feed</span></div></div>
            </div>
            <main class="main page-main" id="main">
                <div class="content-probe"></div>
                <div class="profile-pending" style="display:none"><div class="profile-preview">Profile</div></div>
            </main>
        </div>
        <nav class="bar" data-loaded><ul class="items"><li><a class="item" href="#main">Feed</a></li></ul></nav>
        <div class="bar" role="status" data-pending style="display:none"><div class="items"><span class="item">■</span></div></div>
    </div>
    <dialog class="modal center-on-content" style="width:972px">Post</dialog>`;

        runLayoutInBrowser(t, browser, fixture, verifyNavigation);
    },
);

test(
    'migrated pages and skeleton geometry in Chromium',
    { skip: !browser && 'set LAYOUT_CHROMIUM_PATH to run' },
    t => {
        const compileStyles = (path, transform = css => css) =>
            transform(sass.compile(fileURLToPath(new URL(path, src)), sassOptions).css);
        const landing = compileStyles('pages/main/ui/main.module.scss', css =>
            css.replaceAll('.grid', '.landing-grid'),
        );
        const profile = compileStyles(
            'entities/post/ui/post-grid/post-grid.module.scss',
            css =>
                css
                    .replaceAll('.grid', ':is(.profile-grid, .profile-preview-grid)')
                    .replace(/\.item(?![\w-])/g, '.tile'),
        );
        const shell = compileStyles('widgets/app-layout/ui/app-layout.module.scss', css =>
            css.replaceAll(':global(body)', 'body'),
        );
        const header = compileStyles(
            'widgets/profile-header/ui/profile-header.module.scss',
        );
        const settings = compileStyles(
            'features/edit-profile/ui/edit-profile-form.module.scss',
        );
        const cells = inner => `<div class="item cell">${inner}</div>`.repeat(4);
        const profileHeader = css =>
            `<section class="layout ${css}"><div class="info"><div class="avatar"></div><div class="content">Profile</div></div></section>`;
        const profileSettings = css =>
            `<section class="form ${css}"><div class="columns"><div class="photo">Photo</div><div class="fields"><div class="row"><div>Country</div><div>City</div></div></div></div></section>`;
        const fixture = `<!doctype html><style>
        * { box-sizing: border-box; }
        body { margin: 0; }
        ${stylesheets.join('\n')}
        ${shell}
        ${landing}
        ${profile}
        ${header}
        ${settings}
        .landing-grid article { aspect-ratio: 234 / 240; }
        .settings-form .photo, .settings-preview .photo { width: var(--profile-photo-size); }
    </style>
    <div class="shell" data-app-layout="private">
        <div class="container body">
            <div></div>
            <main class="main page-main">
                <div class="grid landing-grid">${cells('<article>Post</article>')}</div>
                ${profileHeader('profile-header')}
                <div class="grid profile-grid">${cells(
                    '<a class="tile" href="#post">Post</a>',
                )}</div>
                ${profileHeader('profile-preview')}
                <div class="grid profile-preview-grid">${cells(
                    '<div class="skeleton-item"></div>',
                )}</div>
                ${profileSettings('settings-form')}
                ${profileSettings('settings-preview')}
            </main>
        </div>
    </div>`;

        runLayoutInBrowser(t, browser, fixture, verifyPages);
    },
);
