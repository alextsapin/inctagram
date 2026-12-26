import { fileURLToPath } from 'node:url';

import * as sass from 'sass';

import { sassOptions, src } from './load-shared-ui.mjs';

const compile = path => sass.compile(fileURLToPath(new URL(path, src)), sassOptions).css;
const styles = path => compile(`${path}.module.scss`);
const shared = name => styles(`shared/ui/${name}/ui/${name}`);
const tokens = sass.compileString(
    `
    @use '@/shared/styles/vars' as *;
    #thumb { color: $color-accent-500 }
    #hover { color: $color-accent-300 }
    #page { color: $color-dark-700 }
    #compact { color: $color-dark-300 }
`,
    sassOptions,
).css;

// Isolate repeated CSS Module names just as the app does.
const rows = label =>
    Array.from(
        { length: 32 },
        (_, index) =>
            `<div style="min-height:48px;padding:12px">${label} ${index + 1}</div>`,
    ).join('');
const horizontal = label =>
    `<div style="min-width:1200px;height:36px;padding:8px">${label}</div>`;
const controls = `<div class="tabs">${horizontal(
    'Tabs',
)}</div><div class="table-wrapper">${horizontal('Table')}</div>`;

export const scrollbarFixture = `<!doctype html><style>
    ${compile('../app/globals.scss')}
    ${tokens}
    ${shared('modal').replaceAll('.body', '.modal-body')}
    ${shared('tabs')}
    ${shared('table').replaceAll('.wrapper', '.table-wrapper')}
    ${shared('container')}
    ${shared('alert')}
    ${styles('widgets/header/ui/header').replaceAll('.header', '.site-header')}
    ${styles('widgets/app-layout/ui/app-layout').replaceAll(':global(body)', 'body')}
    ${styles('widgets/sidebar/ui/sidebar').replaceAll('.list', '.nav-list')}
    ${styles('widgets/post-likers/ui/post-likes-list').replaceAll('.list', '.likes')}
    ${styles('widgets/post-viewer/ui/post-viewer').replaceAll(
        '.sidebar',
        '.post-sidebar',
    )}
    ${styles('features/create-post/ui/filters-step')}
    ${styles('features/create-post/ui/photo-gallery').replaceAll('.list', '.photos')}
    body { --font-inter: Arial }
    .sample { height: 128px; margin: 16px }
    .modal { width: 480px }
    #editor { padding: 12px }
    #feed { padding: 24px }
    .site-header, aside { padding-inline: 24px; line-height: 56px }
</style>
<div hidden><i id="thumb"></i><i id="hover"></i><i id="page"></i><i id="compact"></i></div>
<div class="shell" data-app-layout="private">
    <header class="site-header">Inctagram</header>
    <div class="body">
        <aside class="sidebar">Profile</aside>
        <main class="main">${controls}<div id="feed" hidden>${rows('Feed')}</div></main>
    </div>
    <div class="container position"><div class="alert fixed success">Saved</div></div>
</div>
<dialog class="modal" id="editor">
    <div class="sample comments">${rows('Comments')}</div>
    <div class="sample likes">${rows('Likes')}</div>
    <div class="sample filters">${rows('Filter')}</div>
    <div class="photos">${horizontal('PhotoGallery')}</div>
    ${controls}${rows('Modal')}
    <dialog class="modal" id="confirm">Close?</dialog>
</dialog>
<dialog class="modal modal-close-outside center-on-content" id="viewer">
    <button class="close close-outside" onclick="this.parentElement.close()">×</button>
    <div class="scrollport">${rows('PostViewer')}</div>
</dialog>`;

export function verifyScrollbars() {
    const find = selector => document.querySelector(selector);
    const check = (condition, message) => {
        if (!condition) throw new Error(message);
    };
    const root = document.documentElement;
    const color = id => getComputedStyle(find(`#${id}`)).color;
    const verify = (selector, compact, horizontal = false) => {
        const element = find(selector);
        const track = color(compact ? 'compact' : 'page');
        const style = getComputedStyle(element);

        if (CSS.supports('selector(::-webkit-scrollbar)')) {
            const bar = part => getComputedStyle(element, `::-webkit-scrollbar${part}`);
            const size = compact ? '6px' : '10px';
            const radius = compact ? '3px' : '4px';

            check(bar('').width === size && bar('').height === size, `${selector} size`);
            check(bar('-track').backgroundColor === track, `${selector} track`);
            check(bar('-thumb').backgroundColor === color('thumb'), `${selector} thumb`);
            ['-track', '-thumb'].forEach(part => {
                check(bar(part).borderRadius === radius, `${selector + part} radius`);
            });
        } else {
            check(
                style.scrollbarWidth === (compact ? 'thin' : 'auto'),
                `${selector} width`,
            );
            check(
                style.scrollbarColor === `${color('thumb')} ${track}`,
                `${selector} colors`,
            );
        }

        const offset = horizontal ? 'scrollLeft' : 'scrollTop';
        const overflow = horizontal ? style.overflowX : style.overflowY;

        check(element === root || overflow === 'auto', `${selector} overflow`);
        element[offset] = 32;
        check(element[offset] > 0, `${selector} scroll`);
        element[offset] = 0;
    };
    const layout = () =>
        JSON.stringify(
            ['header', 'aside', 'main', '.alert'].map(selector => {
                const { left, width } = find(selector).getBoundingClientRect();

                return [left, width];
            }),
        );
    const locked = () => getComputedStyle(root).overflowY === 'hidden';
    const container = find('.position');
    const bounds = container.getBoundingClientRect();
    const alert = find('.alert').getBoundingClientRect();
    const inset = window.innerWidth >= 768 ? 173 : 15;
    const navigation = window.innerWidth >= 768 ? 0 : 60;

    check(getComputedStyle(container).position === 'fixed', 'fixed alert container');
    check(
        bounds.width === Math.min(document.body.clientWidth, 1280),
        'alert container width',
    );
    check(
        alert.left === bounds.left + inset && alert.right <= bounds.right,
        'alert inset',
    );
    check(alert.bottom === window.innerHeight - navigation - 24, 'alert bottom');

    check(
        root.scrollHeight <= window.innerHeight &&
            !locked() &&
            getComputedStyle(root).overflowY !== 'scroll',
        'short page',
    );
    check(getComputedStyle(root).scrollbarGutter === 'stable', 'stable gutter');
    if (CSS.supports('selector(::-webkit-scrollbar)')) {
        const rules = Array.from(document.styleSheets[0].cssRules);

        ['html', '.modal'].forEach(selector => {
            const hover = rules.find(
                rule =>
                    rule.selectorText === `${selector}::-webkit-scrollbar-thumb:hover`,
            );

            check(hover?.style.backgroundColor === color('hover'), `${selector} hover`);
        });
    }
    const before = layout();

    find('#feed').hidden = false;
    verify('html', false);
    verify('main .tabs', false, true);
    verify('main .table-wrapper', false, true);
    check(layout() === before, 'layout on long page');
    const editor = find('#editor');

    editor.showModal();
    check(locked() && layout() === before, 'layout and lock on open');
    verify('#editor', true);
    ['.comments', '.likes', '.filters'].forEach(selector => verify(selector, true));
    ['.photos', '#editor .tabs', '#editor .table-wrapper'].forEach(selector =>
        verify(selector, true, true),
    );
    find('#confirm').showModal();
    check(document.querySelectorAll(':modal').length === 2, 'nested dialog');
    find('#confirm').close();
    check(locked() && editor.matches(':modal'), 'lock after nested close');
    editor.close();
    check(!locked() && layout() === before, 'layout and unlock on close');

    const viewer = find('#viewer');
    const outside = matchMedia('(min-width:768px) and (min-height:640px)').matches;

    viewer.showModal();
    const button = find('.close-outside');
    const insidePosition = window.innerWidth < 768 ? 'sticky' : 'fixed';
    const { x, y, width, height } = button.getBoundingClientRect();

    check(
        getComputedStyle(button).position === (outside ? 'absolute' : insidePosition),
        'close position',
    );
    if (outside)
        check(y + height <= viewer.getBoundingClientRect().top, 'external close');
    const area = outside ? '.scrollport' : '#viewer';

    verify(area, true);
    check(
        outside
            ? getComputedStyle(viewer).overflow === 'visible'
            : getComputedStyle(find('.scrollport')).display === 'contents',
        'single scrollport',
    );
    find(area).scrollTop = 100;
    check(
        document.elementFromPoint(x + width / 2, y + height / 2) === button,
        'close reachable after scroll',
    );
    button.click();
    check(!viewer.open && !locked() && layout() === before, 'close and restore');
}
