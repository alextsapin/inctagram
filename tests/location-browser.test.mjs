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

        const city = 'document.querySelector("#city")';
        const country = 'document.querySelector("#country")';
        const choose = async (id, name) => {
            await click(`#${id}`);
            await evaluate(
                `[...document.querySelectorAll('[role=option]')].find(e=>e.textContent===${JSON.stringify(
                    name,
                )}).click()`,
            );
        };
        const expectLocation = async (nation, town, disabled = false) => {
            await check(
                `${country}?.textContent===${JSON.stringify(
                    nation,
                )} && ${city}?.textContent===${JSON.stringify(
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
        const open = async () => {
            await send('Page.navigate', { url: `${origin}/profile/settings` });
            await expectLocation(
                profile.country ?? 'Country',
                profile.city ?? 'City',
                !profile.country,
            );
        };
        const capture = async name => {
            await evaluate(`${city}.scrollIntoView({block:"center"})`);
            await screenshot(name);
        };

        await resize(1366);
        await open();
        assert.deepEqual(requests, []);
        await choose('country', 'Belarus');
        await choose('city', 'Minsk');
        await choose('country', 'Belarus');
        await expectLocation('Belarus', 'Minsk');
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
        await expectLocation('Ukraine', 'City', true);
        await check('document.body.innerText.includes("Loading cities")', 'loading');
        await capture('loading');
        await choose('country', 'Kazakhstan');
        await check('document.body.innerText.includes("Could not load cities")', 'error');
        await expectLocation('Kazakhstan', 'City', true);
        await capture('error');
        await resize(375);
        await capture('mobile-error');
        await type('#aboutMe', 'Hello');
        await save({ aboutMe: 'Hello', country: 'Kazakhstan', city: null });
        await button('Retry');
        await choose('city', 'Almaty');
        await send('Fetch.continueRequest', { requestId: paused });
        await check(
            "performance.getEntriesByType('resource').some(r=>r.name.endsWith('/cities/UA'))",
            'late response',
        );
        await expectLocation('Kazakhstan', 'Almaty');
        await capture('mobile');
        await choose('country', 'Belarus');
        await expectLocation('Belarus', 'City');
        assert.deepEqual(requests, ['BY', 'UA', 'KZ', 'KZ']);
        await choose('country', 'Antarctica');
        await check('document.body.innerText.includes("No cities available")', 'empty');
        await expectLocation('Antarctica', 'City', true);
        await capture('mobile-empty');
        await resize(1366);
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
            Russia: ['Moscow', 'Saint Petersburg', 'Kazan'],
            Ukraine: ['Kyiv', 'Lviv', 'Odesa'],
        };

        const locations = Object.entries(legacy).flatMap(([nation, towns]) =>
            towns.map(town => [nation, town]),
        );

        await locations.reduce(async (last, [nation, town]) => {
            await last;
            Object.assign(profile, { country: nation, city: town });
            await open();
            await click('#city');
            assert.equal(
                await evaluate(
                    "document.querySelector('#city + ul [aria-selected=true]')?.textContent",
                ),
                town,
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
                "[...document.querySelectorAll('#city span, #country span')].every(el=>el.scrollWidth<=el.clientWidth && el.scrollHeight<=el.clientHeight)",
            ),
            'long saved names fit inside the controls',
        );
        await resize(1366);
        await type('#aboutMe', 'Updated');
        await save({ aboutMe: 'Updated' });
        await choose('country', 'United States');
        await expectLocation('United States', 'City');
        const start = performance.now();

        await click('#city');
        const names = await evaluate(
            "[...document.querySelectorAll('#city + ul li')].map(e=>e.textContent)",
        );

        await evaluate(
            "document.querySelector('#city + ul').getBoundingClientRect().height",
        );
        const opened = performance.now();

        assert.ok(names.length > 10000);
        assert.deepEqual(
            names,
            [...new Set(names)].sort((a, b) => a.localeCompare(b, 'en')),
        );
        await evaluate(
            "const list=document.querySelector('#city + ul');list.scrollTop=list.scrollHeight;document.querySelector('#city').focus()",
        );
        assert.ok(await evaluate('list.scrollTop>0'));
        t.diagnostic(
            `${names.length} cities opened, read and laid out in ${Math.round(
                opened - start,
            )} ms`,
        );
        const key = keyName =>
            send('Input.dispatchKeyEvent', { type: 'keyDown', key: keyName });

        await key('ArrowDown');
        await key('Enter');
        await expectLocation('United States', names[1]);
    },
);
