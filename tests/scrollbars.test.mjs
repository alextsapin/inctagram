import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';

import { runNavigationInChromium, waitFor } from './run-navigation-in-chromium.mjs';
import { scrollbarFixture, verifyScrollbars } from './scrollbar-fixture.mjs';

const browser = process.env.LAYOUT_CHROMIUM_PATH;

[
    [1440, 900],
    [820, 1024],
    [390, 844],
    [1024, 560],
].forEach(([width, height]) => {
    test(
        `scrollbars and dialog scrolling at ${width}×${height}`,
        {
            skip: !browser && 'set LAYOUT_CHROMIUM_PATH to run',
        },
        async t => {
            const { send, evaluate } = await runNavigationInChromium(t, browser);
            const { frameTree } = await send('Page.getFrameTree');

            await send('Emulation.setDeviceMetricsOverride', {
                width,
                height,
                deviceScaleFactor: 1,
                mobile: false,
            });
            await send('Page.setDocumentContent', {
                frameId: frameTree.frame.id,
                html: scrollbarFixture,
            });
            await evaluate(`(${verifyScrollbars.toString()})()`);

            const wheel = x =>
                send('Input.dispatchMouseEvent', {
                    type: 'mouseWheel',
                    x,
                    y: 120,
                    deltaX: 0,
                    deltaY: 160,
                });
            const key = type =>
                send('Input.dispatchKeyEvent', {
                    type,
                    key: 'PageDown',
                    code: 'PageDown',
                    windowsVirtualKeyCode: 34,
                });

            await evaluate('document.querySelector("#editor").showModal()');
            await wheel(4);
            await delay(150);
            assert.equal(await evaluate('scrollY'), 0);
            await evaluate('document.querySelector("#editor").close()');
            await wheel(width / 2);
            await waitFor(() => evaluate('scrollY > 0'), 'wheel scroll after closing');
            await evaluate('window.scrollTo(0,0)');
            await key('rawKeyDown');
            await key('keyUp');
            await waitFor(() => evaluate('scrollY > 0'), 'keyboard scroll after closing');
        },
    );
});
