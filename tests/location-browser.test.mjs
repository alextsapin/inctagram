import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { test } from 'node:test';

import { runNavigationInChromium, waitFor } from './run-navigation-in-chromium.mjs';

const browser = process.env.LAYOUT_CHROMIUM_PATH;
const images = process.env.LOCATION_SCREENSHOT_DIR;
const account = {
    userId: 'location-test',
    username: 'tester',
    email: 'tester@example.test',
};

test(
    'Profile locations in the production app',
    { skip: !browser && 'set LAYOUT_CHROMIUM_PATH' },
    async t => {
        const portProbe = createServer();

        portProbe.listen(0, '127.0.0.1');
        await once(portProbe, 'listening');
        const { port } = portProbe.address();

        await new Promise(resolve => {
            portProbe.close(resolve);
        });
        execFileSync(process.execPath, ['scripts/prepare-standalone.mjs']);
        const origin = `http://127.0.0.1:${port}`;
        const app = spawn(process.execPath, ['.next/standalone/server.js'], {
            env: { ...process.env, HOSTNAME: '127.0.0.1', PORT: String(port) },
            stdio: 'ignore',
            windowsHide: true,
        });

        t.after(() => app.kill());
        await waitFor(
            () =>
                fetch(`${origin}/messenger`)
                    .then(r => r.ok)
                    .catch(() => false),
            'production app',
        );
        const { send, evaluate, on } = await runNavigationInChromium(t, browser);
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
        let paused;
        let fail = true;

        on('Fetch.requestPaused', ({ requestId, request }) => {
            if (request.url.includes('/api/cities/')) {
                const iso = request.url.split('/').pop();

                requests.push(iso);
                if (iso === 'UA' && !paused) {
                    paused = requestId;

                    return;
                }
                if (iso === 'KZ' && fail) {
                    fail = false;
                    send('Fetch.fulfillRequest', { requestId, responseCode: 503 });

                    return;
                }
                send('Fetch.continueRequest', { requestId });

                return;
            }
            let body = {};

            if (request.url.endsWith('/auth/me')) body = account;
            if (request.url.endsWith('/profile')) body = profile;
            if (request.url.includes('ipify.org')) body = { ip: '192.0.2.1' };

            if (request.method === 'PUT') {
                writes.push(JSON.parse(request.postData));
                Object.assign(profile, writes.at(-1));
            }

            send('Fetch.fulfillRequest', {
                requestId,
                responseCode: 200,
                responseHeaders: [
                    { name: 'Content-Type', value: 'application/json' },
                    { name: 'Access-Control-Allow-Origin', value: origin },
                    {
                        name: 'Access-Control-Allow-Headers',
                        value: 'content-type,x-client-ip,authorization',
                    },
                    { name: 'Access-Control-Allow-Methods', value: 'GET, PUT, OPTIONS' },
                    { name: 'Access-Control-Allow-Credentials', value: 'true' },
                ],
                body: Buffer.from(JSON.stringify(body)).toString('base64'),
            });
        });
        await send('Fetch.enable', {
            patterns: [
                { urlPattern: '*/api/v1/*' },
                { urlPattern: '*/api/cities/*' },
                { urlPattern: '*ipify.org*' },
            ],
        });
        await send('Page.enable');
        const check = (expr, label) => waitFor(() => evaluate(expr), label);
        const resize = width =>
            send('Emulation.setDeviceMetricsOverride', {
                width,
                height: 850,
                deviceScaleFactor: 1,
                mobile: false,
            });
        const screenshot = async name => {
            assert.ok(
                await evaluate('document.documentElement.scrollWidth <= innerWidth'),
                'horizontal overflow',
            );
            if (!images) return;
            await mkdir(images, { recursive: true });
            const { data } = await send('Page.captureScreenshot', { format: 'png' });

            await writeFile(join(images, `${name}.png`), Buffer.from(data, 'base64'));
        };
        const click = async selector => {
            const expr = `document.querySelector(${JSON.stringify(selector)})`;

            await check(`${expr} && !${expr}.disabled`, selector);
            await evaluate(`${expr}.click()`);
        };
        const button = async label => {
            const expr = `[...document.querySelectorAll('button')].find(el=>el.getClientRects().length && el.textContent.trim()===${JSON.stringify(
                label,
            )} && !el.disabled)`;

            await check(`!!(${expr})`, label);
            await evaluate(`(${expr}).click()`);
        };

        const key = keyName =>
            send('Input.dispatchKeyEvent', { type: 'keyDown', key: keyName });
        const city = 'document.querySelector("#city")';
        const country = 'document.querySelector("#country")';
        const choose = async (id, name) => {
            await click(`#${id}`);
            if (
                id === 'city' &&
                !(await evaluate(
                    `[...document.querySelectorAll('[role=option]')].some(e=>e.textContent===${JSON.stringify(
                        name,
                    )})`,
                ))
            ) {
                await type('#city', name);
            }
            await evaluate(
                `[...document.querySelectorAll('[role=option]')].find(e=>e.textContent===${JSON.stringify(
                    name,
                )}).click()`,
            );
        };
        const expectLocation = async (nation, town, disabled = false) => {
            await check(
                `${country}?.value===${JSON.stringify(
                    nation,
                )} && ${city}?.value===${JSON.stringify(
                    town,
                )} && ${city}.disabled===${disabled}`,
                `${nation} / ${town}`,
            );
        };
        const type = async (selector, text) => {
            await evaluate(`document.querySelector('${selector}').focus()`);
            await send('Input.insertText', { text });
        };
        const save = async dto => {
            await button('Save Changes');
            await waitFor(() => writes.length, 'profile PUT');
            assert.deepEqual(writes.shift(), dto);
            await click('button[aria-label="Dismiss alert"]');
        };
        const open = async (
            nation = profile.country ?? '',
            town = profile.city ?? '',
        ) => {
            await send('Page.navigate', { url: `${origin}/profile/settings` });
            await expectLocation(nation, town, !profile.country);
        };
        const capture = async name => {
            await evaluate(`${city}.scrollIntoView({block:"center"})`);
            await screenshot(name);
        };

        await resize(1366);
        await open();
        assert.deepEqual(requests, []);
        await click('#country');
        const options =
            "[...document.querySelectorAll('[role=option]')].map(e=>e.textContent)";
        const full = await evaluate(options);

        assert.ok(full.length > 200);
        assert.ok(full.includes('Belorussia') && !full.includes('Belarus'));
        assert.ok(full.includes('Moldavia') && !full.includes('Moldova'));
        assert.ok(full.includes('Kirgiziya') && !full.includes('Kyrgyzstan'));
        await type('#country', ' RuS ');
        const matches = await evaluate(options);

        assert.deepEqual(matches, ['Russia']);
        assert.equal(
            await evaluate("document.querySelector('[role=option] mark').textContent"),
            'Rus',
        );
        await click('[aria-label="Clear search"]');
        assert.deepEqual(await evaluate(options), full);
        assert.ok(await evaluate("document.activeElement.id==='country'"));
        await type('#country', 'king');
        assert.equal(
            await evaluate(
                `document.querySelector('[title="United Kingdom"] mark').textContent`,
            ),
            'King',
        );
        await click('[aria-label="Clear search"]');
        await type('#country', '[.*+');
        await key('Enter');
        assert.ok(
            await evaluate(
                "document.body.innerText.includes('No results found') && !document.querySelector('[role=option]') && !document.querySelector('#country').hasAttribute('aria-activedescendant')",
            ),
        );
        await key('Escape');
        await expectLocation('', '', true);
        assert.deepEqual(requests, []);
        await resize(820);
        await evaluate(`${country}.scrollIntoView({block:'center'})`);
        await click('#country ~ button[aria-label="Toggle options"]');
        await check(`${country}.getAttribute('aria-expanded')==='true'`, 'toggle open');
        await screenshot('tablet');
        assert.ok(
            await evaluate(`(()=>{
            const popup=document.querySelector('#country ~ [popover]').getBoundingClientRect();
            const field=${country}.getBoundingClientRect();
            return popup.width===field.width && popup.top>=0 && popup.bottom<=innerHeight;
        })()`),
        );
        await click('#country ~ button[aria-label="Toggle options"]');
        await check(
            `${country}.getAttribute('aria-expanded')==='false'`,
            'toggle closed',
        );
        await resize(1366);
        await choose('country', 'Belorussia');
        await choose('city', 'Minsk');
        await choose('country', 'Belorussia');
        await expectLocation('Belorussia', 'Minsk');
        await save({ country: 'Belarus', city: 'Minsk' });
        await capture('desktop');
        const resources = await evaluate(
            "performance.getEntriesByType('resource').map(r=>[r.name,r.decodedBodySize])",
        );
        const scripts = resources.filter(([url]) => url.includes('.js'));
        const bytes = scripts.reduce((total, [, size]) => total + size, 0);

        t.diagnostic(
            `JS: ${scripts.length} files, ${bytes} bytes. BY: ${
                resources.find(([url]) => url.endsWith('/cities/BY'))?.[1]
            } bytes`,
        );

        await choose('country', 'Ukraine');
        await waitFor(() => paused, 'paused Ukraine');
        await expectLocation('Ukraine', '', true);
        await check('document.body.innerText.includes("Loading cities")', 'loading');
        await capture('loading');
        await choose('country', 'Kazakhstan');
        await check('document.body.innerText.includes("Could not load cities")', 'error');
        await expectLocation('Kazakhstan', '', true);
        await capture('error');
        await resize(375);
        await capture('mobile-error');
        await type('#aboutMe', 'Hello');
        await save({ aboutMe: 'Hello', country: 'Kazakhstan', city: null });
        await button('Retry');
        await choose('city', 'Alma-Ata');
        await send('Fetch.continueRequest', { requestId: paused });
        await check(
            "performance.getEntriesByType('resource').some(r=>r.name.endsWith('/cities/UA'))",
            'late response',
        );
        await expectLocation('Kazakhstan', 'Alma-Ata');
        await capture('mobile');
        await send('Emulation.setTouchEmulationEnabled', { enabled: true });
        const tap = async selector => {
            const point = await evaluate(`(()=>{
                const rect=document.querySelector(${JSON.stringify(
                    selector,
                )}).getBoundingClientRect();
                return {x:rect.left+10,y:rect.top+10};
            })()`);

            await send('Input.dispatchTouchEvent', {
                type: 'touchStart',
                touchPoints: [point],
            });
            await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        };

        await tap('#country');
        await check(`${country}.getAttribute('aria-expanded')==='true'`, 'touch open');
        await type('#country', 'belor');
        await tap('[role=option]');
        await expectLocation('Belorussia', '');
        await send('Emulation.setTouchEmulationEnabled', { enabled: false });
        assert.deepEqual(requests, ['BY', 'UA', 'KZ', 'KZ']);
        await choose('country', 'Antarctica');
        await check('document.body.innerText.includes("No cities available")', 'empty');
        await expectLocation('Antarctica', '', true);
        await capture('mobile-empty');
        await save({ country: 'Antarctica' });
        await click('#country');
        await type('#country', 'rus');
        await screenshot('mobile-search');
        assert.ok(
            await evaluate(
                "document.querySelector('#country ~ [popover]').getBoundingClientRect().right<=innerWidth",
            ),
        );
        await key('ArrowDown');
        await key('ArrowUp');
        await key('Enter');
        await expectLocation('Russia', '');
        await click('#city');
        const ruStart = performance.now();

        await type('#city', 'kalin');
        await check(`(${options}).includes("Kaliningrad")`, 'Kaliningrad');
        t.diagnostic(`Russia search: ${Math.round(performance.now() - ruStart)} ms`);
        const position = (await evaluate(options)).indexOf('Kaliningrad');

        await Array.from({ length: position }).reduce(async last => {
            await last;
            await key('ArrowDown');
        }, Promise.resolve());
        assert.equal(
            await evaluate(
                "document.getElementById(document.querySelector('#city').getAttribute('aria-activedescendant')).textContent",
            ),
            'Kaliningrad',
        );
        await key('Enter');
        await expectLocation('Russia', 'Kaliningrad');
        assert.deepEqual(writes, []);
        await save({ country: 'Russia', city: 'Kaliningrad' });
        await open();
        const previous = [...requests];
        const submit = "document.querySelector('button[type=submit]').disabled";
        const disabledBefore = await evaluate(submit);

        await click('#country');
        await type('#country', 'Germany');
        await key('Escape');
        await expectLocation('Russia', 'Kaliningrad');
        await click('#city');
        await type('#city', 'arbitrary');
        await send('Input.dispatchMouseEvent', {
            type: 'mousePressed',
            x: 1,
            y: 1,
            button: 'left',
            clickCount: 1,
        });
        await send('Input.dispatchMouseEvent', {
            type: 'mouseReleased',
            x: 1,
            y: 1,
            button: 'left',
            clickCount: 1,
        });
        await expectLocation('Russia', 'Kaliningrad');
        assert.deepEqual(requests, previous);
        assert.equal(await evaluate(submit), disabledBefore);
        await evaluate("document.querySelector('#aboutMe').select()");
        await type('#aboutMe', 'Hello!');
        await click('#country');
        await type('#country', 'ger');
        // A clean location must accept the next profile refresh (keepDirtyValues).
        profile.city = 'Kazan';
        await button('Save Changes');
        await waitFor(() => writes.length, 'unchanged location PUT');
        assert.deepEqual(writes.shift(), { aboutMe: 'Hello!' });
        await click('button[aria-label="Dismiss alert"]');
        await key('Escape');
        await expectLocation('Russia', 'Kazan');
        await resize(1366);
        await click('#country');
        await type('#country', 'ger');
        const point = await evaluate(`(()=>{
            const rect=document.querySelector('[role=option]').getBoundingClientRect();
            return {x:rect.left+10,y:rect.top+10};
        })()`);

        await send('Input.dispatchMouseEvent', {
            ...point,
            type: 'mousePressed',
            button: 'left',
            clickCount: 1,
        });
        await send('Input.dispatchMouseEvent', {
            ...point,
            type: 'mouseReleased',
            button: 'left',
            clickCount: 1,
        });
        await expectLocation('Germany', '');
        await click('#city');
        await type('#city', 'Kaliningrad');
        assert.deepEqual(await evaluate(options), []);
        await key('Escape');
        await choose('country', 'Russia');
        await choose('city', 'Moscow');
        await type('#dateOfBirth', `0101${new Date().getFullYear() - 5}`);
        await click('a[href="/privacy-policy?from=settings"]');
        await click('a[href="/profile/settings?restore=1"]');
        await expectLocation('Russia', 'Moscow');
        assert.equal(
            await evaluate("sessionStorage.getItem('profile-settings-draft')"),
            null,
        );

        const legacy = {
            Belarus: ['Minsk', 'Gomel', 'Brest'],
            Kazakhstan: ['Almaty', 'Astana'],
            Estonia: ['Tallinn'],
            Russia: ['Moscow', 'Saint Petersburg', 'Kazan'],
            Ukraine: ['Kyiv', 'Lviv', 'Odesa'],
        };

        const locations = Object.entries(legacy).flatMap(([nation, towns]) =>
            towns.map(town => [nation, town]),
        );

        await locations.reduce(async (last, [nation, town]) => {
            await last;
            Object.assign(profile, { country: nation, city: town });
            const countryLabel = nation === 'Belarus' ? 'Belorussia' : nation;
            const cityLabel = { Almaty: 'Alma-Ata', Tallinn: 'Tallin' }[town] ?? town;

            await open(countryLabel, cityLabel);
            await click('#city');
            assert.equal(
                await evaluate(
                    "document.querySelector('[role=listbox] [aria-selected=true]')?.textContent",
                ),
                cityLabel,
            );
        }, Promise.resolve());
        Object.assign(profile, {
            country: 'Former country with a very long saved name',
            city: 'Old Town with a very long saved name',
            aboutMe: null,
        });
        await send('Page.navigate', { url: `${origin}/profile/settings` });
        await expectLocation(profile.country, profile.city, true);
        await resize(320);
        await capture('legacy');
        assert.ok(
            await evaluate(
                "[...document.querySelectorAll('#city, #country')].every(el=>el.offsetWidth<=el.parentElement.clientWidth && el.scrollHeight<=el.clientHeight && getComputedStyle(el).textOverflow==='ellipsis')",
            ),
            'long saved names fit inside the controls',
        );
        await resize(1366);
        await type('#aboutMe', 'Updated');
        await save({ aboutMe: 'Updated' });
        await choose('country', 'United States');
        await expectLocation('United States', '');
        const start = performance.now();

        await click('#city');
        const total = await evaluate(
            "Number(document.querySelector('[role=option]').getAttribute('aria-setsize'))",
        );

        await evaluate(
            "const list=document.querySelector('[role=listbox]');list.getBoundingClientRect().height",
        );
        const opened = performance.now();
        // Inspect every rendered window, including the last one.
        const { result, exceptionDetails } = await send('Runtime.evaluate', {
            awaitPromise: true,
            returnByValue: true,
            expression: `(async()=>{
                const names=[];
                const height=list.querySelector('[role=option]').offsetHeight;
                while(names.length<${total}){
                    const before=names.length;
                    list.querySelectorAll('[role=option]').forEach(row=>{
                        names[Number(row.getAttribute('aria-posinset'))-1]=row.textContent;
                    });
                    if(names.length===before)throw Error('Missing rows at '+before);
                    list.scrollTop=names.length*height;
                    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
                }
                return names;
            })()`,
        });

        assert.ok(!exceptionDetails, exceptionDetails?.exception?.description);
        const names = result.value;

        assert.equal(names.length, total);

        assert.ok(names.length > 10000);
        assert.deepEqual(
            names,
            [...new Set(names)].sort((a, b) => a.localeCompare(b, 'en')),
        );
        await evaluate(
            "list.scrollTop=list.scrollHeight;document.querySelector('#city').focus()",
        );
        assert.ok(await evaluate('list.scrollTop>0'));
        t.diagnostic(
            `${names.length} cities opened and laid out in ${Math.round(
                opened - start,
            )} ms`,
        );

        await key('ArrowDown');
        await key('Enter');
        await expectLocation('United States', names[1]);
        const usStart = performance.now();

        await type('#city', 'new york');
        await check(
            `(${options}).some(label=>label.startsWith('New York'))`,
            'US search',
        );
        t.diagnostic(`US search: ${Math.round(performance.now() - usStart)} ms`);
        await send('Input.dispatchKeyEvent', {
            type: 'rawKeyDown',
            key: 'Tab',
            windowsVirtualKeyCode: 9,
        });
        await expectLocation('United States', names[1]);
        assert.equal(await evaluate('document.activeElement.id'), 'aboutMe');
        assert.equal(requests.filter(iso => iso === 'US').length, 1);
    },
);
