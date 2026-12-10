export const verifyPages = frame => {
    const doc = frame.contentDocument;
    const bounds = selector => doc.querySelector(selector).getBoundingClientRect();
    const same = (actual, expected, label) => {
        if (Math.abs(actual - expected) > 0.1) {
            throw new Error(
                `${frame.width}px ${label}: expected ${expected}, got ${actual}`,
            );
        }
    };
    const columns = selector => {
        const cells = Array.from(doc.querySelector(selector).children);
        const { top } = cells[0].getBoundingClientRect();

        return cells.filter(
            cell => Math.abs(cell.getBoundingClientRect().top - top) < 0.1,
        ).length;
    };

    frame.setAttribute('height', '2300');
    [
        [320, 1, 2],
        [640, 2, 2],
        [767, 3, 3],
        [768, 3, 3],
        [1023, 4, 4],
        [1024, 3, 3],
        [1280, 4, 4],
        [3840, 4, 4],
    ].forEach(([width, landing, profile]) => {
        frame.setAttribute('width', String(width));
        same(
            doc.documentElement.scrollWidth,
            doc.documentElement.clientWidth,
            'document width',
        );
        same(columns('.landing-grid'), landing, 'landing columns');
        same(columns('.profile-grid'), profile, 'profile columns');
        same(columns('.profile-preview-grid'), profile, 'profile skeleton columns');
        same(
            bounds('.profile-grid .tile').width,
            bounds('.profile-preview-grid .skeleton-item').width,
            'profile tile skeleton width',
        );
        same(
            bounds('.profile-grid .tile').height,
            bounds('.profile-preview-grid .skeleton-item').height,
            'profile tile skeleton height',
        );
        same(
            bounds('.profile-header .avatar').width,
            bounds('.profile-preview .avatar').width,
            'profile avatar skeleton width',
        );
        same(
            bounds('.settings-form .fields').width,
            bounds('.settings-preview .fields').width,
            'settings skeleton fields width',
        );
        same(
            columns('.settings-form .columns'),
            bounds('.settings-form').width >= 672 ? 2 : 1,
            'settings columns',
        );
        same(
            columns('.settings-form .row'),
            bounds('.settings-form .fields').width >= 420 ? 2 : 1,
            'settings country/city columns',
        );
    });

    frame.setAttribute('width', '1280');
    same(bounds('.main').width, 972, 'Main width');
    same(bounds('.landing-grid > :first-child').width, 234, 'landing card width');
    same(
        bounds('.landing-grid > :nth-child(2)').left -
            bounds('.landing-grid > :first-child').right,
        12,
        'landing gap',
    );
    same(bounds('.settings-form .photo').width, 192, 'avatar column width');
    same(bounds('.settings-form .fields').width, 740, 'form column width');
    same(
        bounds('.settings-form .fields').left - bounds('.settings-form .photo').right,
        40,
        'settings gap',
    );
};
