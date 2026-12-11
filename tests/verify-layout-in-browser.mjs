export const verifyLayout = frame => {
    const doc = frame.contentDocument;
    const select = selector => doc.querySelector(selector);
    const css = selector => frame.contentWindow.getComputedStyle(select(selector));
    const rect = selector => select(selector).getBoundingClientRect();
    const tracks = selector => css(selector).gridTemplateColumns.split(' ').length;
    const columnGap = (first, second) =>
        Math.round(rect(second).left - rect(first).right);
    const equal = (actual, expected, description) => {
        if (actual !== expected) {
            throw new Error(
                `${frame.width}px ${description} expected ${expected}, got ${actual}`,
            );
        }
    };

    const viewports = [
        // Width, responsive columns, row gap, primary column span, primary row span.
        [320, 12, 8, 12, 1],
        [639, 12, 8, 12, 1],
        [640, 4, 8, 2, 2],
        [767, 4, 8, 2, 2],
        [768, 8, 0, 2, 2],
        [1023, 8, 0, 2, 2],
        [1024, 12, 20, 3, 2],
        [1279, 12, 20, 3, 2],
        [1280, 6, 12, 3, 3],
        [1920, 6, 12, 3, 3],
    ];

    frame.setAttribute('height', '600');
    viewports.forEach(([width, columns, gap, span, rowSpan]) => {
        frame.setAttribute('width', String(width));

        equal(doc.documentElement.clientWidth, width, 'viewport width');
        equal(doc.documentElement.scrollWidth, width, 'document scroll width');
        equal(rect('.fixture').width, Math.min(1280, width), 'container width');
        equal(
            rect('.fixture').left,
            Math.max(0, (width - 1280) / 2),
            'container centering',
        );
        equal(
            css('.fixture').paddingInlineStart,
            width < 768 ? '15px' : '0px',
            'mobile padding',
        );
        equal(css('.without-padding').paddingInlineStart, '0px', 'padding opt-out');

        equal(tracks('.defaults'), 12, 'default columns');
        equal(css('.defaults').rowGap, '12px', 'default row gap');
        equal(
            columnGap('.default-item', '.defaults > :nth-child(2)'),
            12,
            'default column gap when space permits',
        );
        equal(css('.default-item').gridColumnStart, 'span 1', 'default span');
        equal(css('.default-item').gridRowStart, 'span 1', 'default row span');

        equal(tracks('.responsive'), columns, 'responsive columns');
        equal(css('.responsive').rowGap, `${gap}px`, 'responsive row gap');
        equal(columnGap('.first-probe', '.second-probe'), gap, 'responsive column gap');
        equal(css('.primary').gridColumnStart, `span ${span}`, 'responsive span and cap');
        equal(css('.primary').gridRowStart, `span ${rowSpan}`, 'responsive row span');
        equal(
            rect('.primary').height,
            12 * rowSpan + gap * (rowSpan - 1),
            'spanned row height',
        );

        const nestedColumns = width < 1280 ? 12 : 3;

        equal(tracks('.nested'), nestedColumns, 'independent nested columns');
        equal(
            css('.nested').rowGap,
            width < 768 ? '12px' : '5px',
            'independent nested gap',
        );
        equal(
            css('.nested-item').gridColumnStart,
            `span ${nestedColumns}`,
            'cap uses nearest grid',
        );
        equal(css('.nested-item').gridRowStart, 'span 1', 'independent nested row span');

        equal(rect('.narrow').width, 70, 'narrow nested grid width');
        equal(tracks('.narrow'), 12, 'narrow nested columns');
        equal(css('.narrow').rowGap, '12px', 'narrow row gap');
        equal(
            columnGap('.narrow > :first-child', '.narrow > :nth-child(2)'),
            3,
            'narrow column gap shrinks',
        );
        equal(select('.narrow').scrollWidth, 70, 'narrow scroll width');
        equal(
            rect('.narrow > :last-child').right <= rect('.narrow').right + 0.02,
            true,
            'last track fits',
        );
        equal(rect('.narrow > :first-child').width > 0, true, 'narrow tracks have room');
    });
};
