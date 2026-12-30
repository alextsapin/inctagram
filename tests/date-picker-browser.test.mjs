import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';

import { runNavigationInChromium, waitFor } from './run-navigation-in-chromium.mjs';

const browser = process.env.LAYOUT_CHROMIUM_PATH;
const images = process.env.DATE_PICKER_SCREENSHOT_DIR;

// Only the isolated build includes the component fixture. Never copy local credentials.
const startApp = async t => {
    const root = resolve('.next');

    await mkdir(root, { recursive: true });
    const dir = await mkdtemp(join(root, 'date-picker-'));
    let app;

    t.after(async () => {
        if (app && app.exitCode === null) {
            app.kill();
            await once(app, 'exit');
        }
        assert.equal(dirname(resolve(dir)), root);
        await rm(dir, { recursive: true, force: true, maxRetries: 6 });
    });
    await Promise.all(
        [
            'app',
            'pages',
            'src',
            'public',
            'package.json',
            'tsconfig.json',
            'next.config.ts',
        ].map(name => cp(name, join(dir, name), { recursive: true })),
    );
    await cp(
        'tests/fixtures/date-picker-page.tsx',
        join(dir, 'app/picker-test/page.tsx'),
    );
    const next = resolve('node_modules/next/dist/bin/next');
    const options = {
        cwd: dir,
        windowsHide: true,
        env: {
            ...process.env,
            NEXT_PUBLIC_API_URL: '',
            SERVER_API_URL: '',
            NEXT_PUBLIC_CLIENT_IP_ENABLED: 'false',
        },
    };

    execFileSync(process.execPath, [next, 'build'], options);
    const probe = createServer();

    probe.listen(0, '127.0.0.1');
    await once(probe, 'listening');
    const { port } = probe.address();

    await new Promise(done => {
        probe.close(done);
    });
    app = spawn(
        process.execPath,
        [next, 'start', '-H', '127.0.0.1', '-p', String(port)],
        options,
    );
    const origin = `http://127.0.0.1:${port}`;

    await waitFor(
        () =>
            fetch(`${origin}/messenger`)
                .then(r => r.ok)
                .catch(() => false),
        'app',
    );

    return origin;
};

test(
    'DatePicker in profile, Modal and range picker',
    { skip: !browser && 'set LAYOUT_CHROMIUM_PATH' },
    async t => {
        const origin = await startApp(t);
        const { send, evaluate, on } = await runNavigationInChromium(t, browser);
        const account = {
            userId: 'picker',
            username: 'tester',
            email: 'tester@example.test',
        };
        const profile = {
            ...account,
            firstName: 'John',
            lastName: 'Smith',
            dateOfBirth: null,
            aboutMe: null,
            country: null,
            city: null,
            avatar: null,
        };
        const writes = [];
        const requests = [];

        on('Fetch.requestPaused', ({ requestId, request }) => {
            requests.push(request.url);
            if (request.method === 'PUT') {
                writes.push(JSON.parse(request.postData));
                Object.assign(profile, writes.at(-1));
            }
            let body = {};

            if (request.url.endsWith('/auth/me')) body = account;
            if (request.url.endsWith('/profile')) body = profile;
            send('Fetch.fulfillRequest', {
                requestId,
                responseCode: 200,
                responseHeaders: [{ name: 'Content-Type', value: 'application/json' }],
                body: Buffer.from(JSON.stringify(body)).toString('base64'),
            });
        });
        await send('Fetch.enable', { patterns: [{ urlPattern: '*/api/v1/*' }] });
        const check = expr => waitFor(() => evaluate(expr), expr);
        const el = selector => `document.querySelector(${JSON.stringify(selector)})`;
        const click = async selector => {
            await check(`${el(selector)} && !${el(selector)}.disabled`);
            await evaluate(`${el(selector)}.click()`);
        };
        const press = async (key, windowsVirtualKeyCode, modifiers = 0) => {
            const params = { key, windowsVirtualKeyCode, modifiers };

            await send('Input.dispatchKeyEvent', {
                type: 'keyDown',
                text: key === 'Enter' ? '\r' : undefined,
                ...params,
            });
            await send('Input.dispatchKeyEvent', { type: 'keyUp', ...params });
        };
        const open = '#dateOfBirth + button';
        const input = el('#dateOfBirth');
        const year = '[aria-label^="Choose year,"]';
        const month = '[aria-label^="Choose month,"]';
        const cells = '[role=group] button[aria-pressed]';
        const grid = `[...document.querySelectorAll('${cells}')]`;
        const day = `td[data-day]:not([data-outside]) button`;
        const choose = async (selector, text) => {
            const item = `[...document.querySelectorAll('${selector}')].find(b=>b.textContent===${JSON.stringify(
                String(text),
            )})`;

            await check(`!!${item}`);
            await evaluate(`${item}.click()`);
        };
        const enterDate = async text => {
            await evaluate(`${input}.select()`);
            await send('Input.insertText', { text });
        };
        const expectDate = date => check(`${input}?.value==='${date}'`);
        const period = text =>
            check(`${el('[role=group] [role=status]')}?.textContent==='${text}'`);
        const navigate = path => send('Page.navigate', { url: origin + path });
        const submit = el('form button[type=submit]');
        const closed = () => check(`${el(open)}.getAttribute('aria-expanded')==='false'`);
        const resize = width =>
            send('Emulation.setDeviceMetricsOverride', {
                width,
                height: width === 320 ? 568 : 850,
                deviceScaleFactor: 1,
                mobile: false,
            });
        const inspect = async name => {
            await check(`document.documentElement.scrollWidth<=innerWidth && [...document.querySelectorAll('[role=group] button')].every(b=>{
            const r=b.getBoundingClientRect();
            return r.left>=0 && r.right<=innerWidth && b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
        })`);
            if (!images) return;
            await mkdir(images, { recursive: true });
            const { data } = await send('Page.captureScreenshot', { format: 'png' });

            await writeFile(join(images, `${name}.png`), Buffer.from(data, 'base64'));
        };

        await resize(1280);
        await navigate('/profile/settings');
        await expectDate('');
        await check(`!${submit}.disabled`);
        await evaluate(
            'window.submits=0;document.addEventListener("submit",()=>window.submits++)',
        );
        const initialRequests = requests.length;
        const current = await evaluate('new Date().getFullYear()');

        await click(open);
        await click(year);
        await check(
            `${grid}.length===12 && document.activeElement.textContent==='${current}'`,
        );
        await click('[aria-label="Previous 12 years"]');
        await period(`${current - 23} – ${current - 12}`);
        await click('[aria-label="Next 12 years"]');
        await period(`${current - 11} – ${current}`);
        const goToYear = async target => {
            const end = Number(await evaluate(`${grid}.at(-1).textContent`));
            const pages = Math.floor((end - target) / 12);

            await Array.from({ length: pages }).reduce(async previous => {
                await previous;
                await click('[aria-label="Previous 12 years"]');
            }, Promise.resolve());
            await choose(cells, target);
        };

        await goToYear(1990);
        await click(month);
        await check(`${grid}.length===12`);
        await click('[aria-label="Previous year"]');
        await period('1989');
        await click('[aria-label="Next year"]');
        await period('1990');
        await choose(cells, 'May');
        await period('May 1990');
        await expectDate('');
        assert.equal(await evaluate('window.submits'), 0);
        assert.equal(requests.length, initialRequests);
        await choose(day, 15);
        await expectDate('15/05/1990');
        await closed();
        await click('form button[type=submit]');
        await waitFor(() => writes.length, 'profile PUT');
        assert.deepEqual(writes, [{ dateOfBirth: '15.05.1990' }]);
        await click('[aria-label="Dismiss alert"]');
        await navigate('/profile/settings');
        await expectDate('15/05/1990');
        await check(`!${submit}.disabled`);
        await click(open);
        await period('May 1990');
        await click(month);
        await click(year);
        await goToYear(1980);
        await period('1980');
        await choose(cells, 'Jan');
        await period('January 1980');
        await press('Escape', 27);
        await closed();
        assert.ok(
            await evaluate(`document.activeElement===${el(open)} && !${submit}.disabled`),
        );
        await expectDate('15/05/1990');

        await [1440, 1280, 768, 375, 320].reduce(async (previous, width) => {
            await previous;
            await resize(width);
            await evaluate(
                `${input}.scrollIntoView({block:'center',behavior:'instant'})`,
            );
            await click(open);
            await period('May 1990');
            await inspect(`days-${width}`);
            await click(month);
            await inspect(`months-${width}`);
            await click(year);
            await inspect(`years-${width}`);
            await click(open);
            await closed();
        }, Promise.resolve());

        await resize(1280);
        await click(open);
        await click(month);
        await send('Input.dispatchMouseEvent', {
            type: 'mousePressed',
            x: 3,
            y: 3,
            button: 'left',
            clickCount: 1,
        });
        await send('Input.dispatchMouseEvent', {
            type: 'mouseReleased',
            x: 3,
            y: 3,
            button: 'left',
            clickCount: 1,
        });
        await closed();
        await expectDate('15/05/1990');
        await click(open);
        await choose(day, 15);
        await expectDate('15/05/1990');
        await closed();
        await enterDate('3102');
        await expectDate('31/02');
        await evaluate(`${input}.blur()`);
        await expectDate('15/05/1990');
        await enterDate('31021993');
        await evaluate(`${input}.blur()`);
        await expectDate('15/05/1990');
        await click(open);
        await click(year);
        await enterDate('29022024');
        await period('February 2024');
        await check(
            `${input}.ariaInvalid==='true' && ${submit}.disabled && document.body.innerText.includes('A user under 13')`,
        );
        await click(year);
        await goToYear(2023);
        await period('February 2023');
        assert.equal(await evaluate(`document.querySelectorAll('${day}').length`), 28);
        await expectDate('29/02/2024');
        await press('Escape', 27);
        await evaluate(`${input}.select()`);
        await press('Backspace', 8);
        await expectDate('');
        await check("document.body.innerText.includes('Date of birth is required')");
        const thirteen = await evaluate(
            "(()=>{const d=new Date();if(d.getMonth()===1 && d.getDate()===29)d.setDate(28);d.setFullYear(d.getFullYear()-13);return d.toLocaleDateString('en-GB')})()",
        );

        await enterDate(thirteen);
        await check(`${input}.ariaInvalid==='false' && !${submit}.disabled`);
        assert.equal(writes.length, 1);
        await enterDate('01011995');
        await click(open);
        await period('January 1995');
        await click('[aria-label="Previous month"]');
        await period('December 1994');
        await click('[aria-label="Next month"]');
        await period('January 1995');
        await evaluate("document.querySelector('td[aria-selected=true] button').focus()");
        await press('ArrowRight', 39);
        await check("document.activeElement.textContent==='2'");
        await press('Enter', 13);
        await expectDate('02/01/1995');
        await click(open);
        await click(month);
        await click(year);
        await goToYear(1990);
        await choose(cells, 'Aug');
        await choose(day, 25);
        await expectDate('25/08/1990');
        await closed();

        await navigate('/picker-test');
        await check("!!document.querySelector('dialog[open] #single')");
        await click('#single + button');
        await click(year);
        await click('[aria-label="Previous 12 years"]');
        await click('[aria-label="Next 12 years"]');
        await evaluate(`${grid}.find(b=>b.tabIndex===0).focus()`);
        await press('ArrowLeft', 37);
        await press('ArrowUp', 38);
        await check(`document.activeElement.textContent==='${current - 4}'`);
        await press('ArrowDown', 40);
        await press('Enter', 13);
        await check(`document.activeElement===${el(year)}`);
        await press('Tab', 9, 8);
        await check(`document.activeElement===${el(month)}`);
        await press(' ', 32);
        await check(
            `${grid}.filter(b=>b.tabIndex===0).length===1 && document.activeElement.dataset.active==='true'`,
        );
        const december = await evaluate('new Date().getMonth() === 11');

        await press(december ? 'ArrowLeft' : 'ArrowRight', december ? 37 : 39);
        await press(' ', 32);
        await check(`document.activeElement===${el(month)}`);
        assert.deepEqual(
            await evaluate("JSON.parse(document.querySelector('#state').textContent)"),
            { changes: 0, isDirty: false },
        );
        await click(year);
        await click('#reset');
        await period('January 1995');
        await check("document.querySelector('#single').value==='01/01/1995'");
        await click(year);
        await press('Escape', 27);
        await check(
            "document.activeElement===document.querySelector('dialog[open] #single + button')",
        );
        await press('Escape', 27);
        await check("!document.querySelector('dialog[open]')");
        assert.ok(
            await evaluate(
                "document.querySelector('#disabled').disabled && document.querySelector('#disabled + button').disabled",
            ),
        );
        await click('#range');
        await click('#range + div nav button:last-child');
        await choose(day, 10);
        await choose(day, 15);
        await check(
            "document.querySelector('#range').textContent.startsWith('10/') && document.querySelector('#range').textContent.includes(' - 15/')",
        );
        await check("document.querySelectorAll('td[aria-selected=true]').length===6");
        await press('Escape', 27);
        await check(
            "document.querySelector('#range').getAttribute('aria-expanded')==='false'",
        );
    },
);
