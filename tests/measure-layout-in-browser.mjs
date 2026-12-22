export const measureHeader = () => {
    const header = document.querySelector('header');
    const logo = header.querySelector('a[href="/"]');
    const language = header.querySelector('button[aria-label^="Language:"]');
    const actions = language.parentElement.parentElement;
    const pending = actions.querySelector('[role="status"]');
    const buttons =
        pending ?? actions.querySelector('a[href^="/sign-in"]')?.parentElement;
    const container = header.firstElementChild.getBoundingClientRect();
    const logoBox = logo.getBoundingClientRect();
    const languageBox = language.getBoundingClientRect();
    const actionsBox = actions.getBoundingClientRect();
    const buttonBoxes = Array.from(buttons?.children ?? [], child => {
        const control = pending ? child.firstElementChild : child;

        return control.getBoundingClientRect();
    });
    const bell = actions.querySelector('[aria-label$="unread notifications"]');
    const more = actions.querySelector('button[aria-label="More navigation"]');

    return {
        height: header.getBoundingClientRect().height,
        width: container.width,
        left: logoBox.left - container.left,
        right: actionsBox.right - container.left,
        language: [languageBox.width, languageBox.height],
        languageLeft: languageBox.left - container.left,
        languageRight: languageBox.right - container.left,
        buttons: buttonBoxes.map(box => [
            box.left - container.left,
            box.width,
            box.height,
        ]),
        labels: pending
            ? []
            : Array.from(buttons?.children ?? [], child => child.textContent.trim()),
        pending: Boolean(pending),
        bellBeforeLanguage: Boolean(
            bell && bell.getBoundingClientRect().right <= languageBox.left,
        ),
        moreBeforeLanguage: Boolean(
            more?.getClientRects().length &&
                more.getBoundingClientRect().right <= languageBox.left,
        ),
        overflow:
            logoBox.right > actionsBox.left ||
            languageBox.left < actionsBox.left ||
            document.documentElement.scrollWidth > document.documentElement.clientWidth,
    };
};

export const measureProfileHeader = () => {
    const main = document.querySelector('main');
    const skeleton = main.querySelector('[aria-label="Loading profile"]');
    const title = main.querySelector('h1');
    const section = skeleton
        ? skeleton.firstElementChild.firstElementChild
        : title.closest('section');
    const [avatar, content] = section.children;
    const [name, stats] = content.children;
    const actions = name.querySelector('[data-profile-actions]');
    const avatarBox = avatar.getBoundingClientRect();
    const contentBox = content.getBoundingClientRect();
    const titleBox = name.firstElementChild.getBoundingClientRect();
    const group = actions?.getBoundingClientRect();
    const statBoxes = Array.from(stats.children, child => child.getBoundingClientRect());

    return {
        main: main.clientWidth,
        gutter:
            window.innerWidth - document.documentElement.getBoundingClientRect().width,
        profileWidth: section.getBoundingClientRect().width,
        avatar: [avatarBox.width, avatarBox.height],
        avatarSide:
            avatarBox.right <= contentBox.left && avatarBox.top === contentBox.top,
        actionsStacked: group ? group.top >= titleBox.bottom - 0.5 : null,
        actionSizes: Array.from(actions?.children ?? [], child => {
            const box = child.getBoundingClientRect();

            return [box.width, box.height, box.x - group.x, box.y - group.y];
        }),
        statCount: statBoxes.length,
        statRows: new Set(statBoxes.map(box => box.top)).size,
        statHeights: statBoxes.map(box => box.height),
        overflow:
            [main, section, content, name, stats, actions]
                .filter(Boolean)
                .some(element => element.scrollWidth > element.clientWidth) ||
            document.documentElement.scrollWidth > document.documentElement.clientWidth,
    };
};
