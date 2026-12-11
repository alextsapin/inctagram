export const verifyNavigation = frame => {
    const doc = frame.contentDocument;
    const viewport = frame.contentWindow;
    const select = selector => doc.querySelector(selector);
    const style = selector => viewport.getComputedStyle(select(selector));
    const bounds = selector => select(selector).getBoundingClientRect();
    const near = (actual, expected, label) => {
        if (Math.abs(actual - expected) > 0.1 || !Number.isFinite(actual)) {
            throw new Error(
                `${frame.width}px ${label} expected ${expected}, got ${actual}`,
            );
        }
    };

    const setNavigation = state => {
        select('.shell').dataset.appLayout = state === 'guest' ? 'public' : 'private';
        doc.querySelectorAll('[data-pending]').forEach(element => {
            element.style.setProperty('display', state === 'pending' ? '' : 'none');
        });
        doc.querySelectorAll('[data-loaded]').forEach(element => {
            element.style.setProperty('display', state === 'authenticated' ? '' : 'none');
        });
    };

    const widths = [
        320, 360, 390, 430, 639, 640, 767, 768, 820, 1023, 1024, 1279, 1280, 1440, 1920,
        2560,
    ];

    frame.setAttribute('height', '900');
    widths.forEach(width => {
        frame.setAttribute('width', String(width));
        const sidebarColumn = width < 1024 ? 64 : 220;
        const sidebarWidth = width < 768 ? 0 : sidebarColumn;
        const barHeight = width < 768 ? 60 : 0;

        setNavigation('authenticated');
        near(doc.documentElement.scrollWidth, width, 'document scroll width');
        near(bounds('.body').width, Math.min(width, 1280), 'AppLayout width');
        near(bounds('.sidebar[data-loaded]').width, sidebarWidth, 'Sidebar width');
        near(bounds('.bar[data-loaded]').height, barHeight, 'bottom bar height');
        near(
            bounds('.bar[data-loaded]').width,
            barHeight ? width : 0,
            'bottom bar width',
        );
        near(
            parseFloat(style('main').paddingBottom),
            width < 768 ? 100 : 49,
            'Main bottom padding',
        );
        near(bounds('main').top, 60, 'Main starts after Header');

        if (sidebarWidth) {
            const rightInset = Math.min(64, width * 0.05);
            const offset = sidebarWidth + 24 - rightInset;

            near(bounds('.sidebar[data-loaded]').top, 60, 'Sidebar starts after Header');
            near(
                bounds('main').left - bounds('.sidebar[data-loaded]').right,
                24,
                'Main gap',
            );
            near(
                bounds('.body').right - bounds('main').right,
                rightInset,
                'Main right inset',
            );
            near(
                parseFloat(style('body').getPropertyValue('--app-sidebar-width')),
                sidebarWidth,
                'dialog sidebar variable',
            );
            near(
                parseFloat(style('dialog').insetInlineStart),
                Math.max(0, Math.min(width - 1100, offset)),
                'clamped dialog offset',
            );
        } else {
            near(bounds('main').left, 15, 'mobile Main inset');
            near(parseFloat(style('dialog').insetInlineStart), 0, 'mobile dialog offset');
        }

        if (width >= 1280) near(bounds('main').width, 972, 'desktop Main width');

        select('.profile-pending').style.display = '';
        near(
            bounds('.profile-pending').left,
            bounds('main').left,
            'profile skeleton left edge',
        );
        near(
            bounds('.profile-pending').width,
            bounds('main').width,
            'profile skeleton width',
        );
        select('.profile-pending').style.display = 'none';

        setNavigation('pending');
        near(
            bounds('.sidebar[data-pending]').width,
            sidebarWidth,
            'Sidebar skeleton width',
        );
        near(bounds('.bar[data-pending]').height, barHeight, 'bottom skeleton height');
        near(
            bounds('.content-probe').top,
            width < 768 ? 84 : 95,
            'pending content start',
        );
        if (width >= 768)
            near(
                bounds('.label-skeleton').width > 0 ? 1 : 0,
                width >= 1024 ? 1 : 0,
                'skeleton labels',
            );

        setNavigation('guest');
        near(
            bounds('.sidebar[data-loaded]').width +
                bounds('.sidebar[data-pending]').width,
            0,
            'guest Sidebar',
        );
        near(
            bounds('.bar[data-loaded]').height + bounds('.bar[data-pending]').height,
            0,
            'guest bottom bar',
        );
        near(
            parseFloat(style('main').paddingBottom),
            width < 768 ? 40 : 49,
            'guest Main bottom padding',
        );
        near(bounds('.content-probe').top, width < 768 ? 84 : 95, 'guest content start');
    });

    setNavigation('authenticated');
    frame.setAttribute('width', '390');
    frame.setAttribute('height', '320');
    select('.content-probe').style.height = '700px';
    viewport.scrollTo(0, doc.documentElement.scrollHeight);
    near(
        bounds('.bar[data-loaded]').bottom,
        320,
        'bar remains at the bottom after scrolling',
    );
    near(
        bounds('.bar[data-loaded]').top - bounds('.content-probe').bottom,
        40,
        'last content scrolls above the bar',
    );

    frame.setAttribute('width', '1024');
    frame.setAttribute('height', '250');
    viewport.scrollTo(0, 0);
    const list = select('.sidebar[data-loaded] .list');

    Array.from({ length: 7 }, () => list.firstElementChild.cloneNode(true)).forEach(row =>
        list.append(row),
    );
    near(bounds('.sidebar[data-loaded]').height, 190, 'short viewport Sidebar height');
    const sidebar = select('.sidebar[data-loaded]');

    sidebar.scrollTop = sidebar.scrollHeight;
    if (sidebar.scrollTop <= 0) throw new Error('Short viewport Sidebar must scroll');
};
