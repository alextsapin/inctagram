import { useLayoutEffect, useRef, type RefObject } from 'react';

const MAX_HEIGHT = 216;

export const usePopup = (
    root: RefObject<HTMLDivElement | null>,
    open: boolean,
    active: number,
    query: string | null,
): RefObject<HTMLDivElement | null> => {
    const popup = useRef<HTMLDivElement>(null);

    useLayoutEffect(() => {
        const panel = popup.current;
        const field = root.current;

        if (!open || !panel || !field) return;

        const viewport = window.visualViewport;
        const position = (): void => {
            const rect = field.getBoundingClientRect();
            const top = viewport?.offsetTop ?? 0;
            const bottom = top + (viewport?.height ?? window.innerHeight);
            const above = rect.top - top;
            const below = bottom - rect.bottom;
            const flip = below < MAX_HEIGHT && above > below;

            panel.style.width = `${rect.width}px`;
            panel.style.left = `${rect.left}px`;
            panel.style.setProperty(
                '--list-height',
                `${Math.min(MAX_HEIGHT, Math.max(0, flip ? above : below))}px`,
            );
            panel.style.top = `${flip ? rect.top + 1 : rect.bottom - 1}px`;
            panel.style.transform = flip ? 'translateY(-100%)' : '';
            panel.style.visibility =
                rect.bottom < top || rect.top > bottom ? 'hidden' : '';
        };

        if (!panel.matches(':popover-open')) panel.showPopover();
        position();
        const observer = new ResizeObserver(position);

        observer.observe(field);
        window.addEventListener('scroll', position, true);
        window.addEventListener('resize', position);
        viewport?.addEventListener('resize', position);
        viewport?.addEventListener('scroll', position);

        return () => {
            observer.disconnect();
            window.removeEventListener('scroll', position, true);
            window.removeEventListener('resize', position);
            viewport?.removeEventListener('resize', position);
            viewport?.removeEventListener('scroll', position);
        };
    }, [root, open]);

    useLayoutEffect(() => {
        const row = popup.current?.querySelector<HTMLElement>(
            `[aria-posinset="${active + 1}"]`,
        );
        const container = row?.parentElement;

        if (!row || !container) return;
        const top = row.offsetTop;
        const bottom = top + row.offsetHeight;

        if (top < container.scrollTop) container.scrollTop = top;
        else if (bottom > container.scrollTop + container.clientHeight)
            container.scrollTop = bottom - container.clientHeight;
    }, [active, query, open]);

    return popup;
};
