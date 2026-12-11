import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export const runLayoutInBrowser = (t, browser, fixture, verify) => {
    const fixtureLiteral = JSON.stringify(fixture).replaceAll('<', '\\u003c');
    const dir = mkdtempSync(join(tmpdir(), 'inctagram-layout-test-'));
    const entry = join(dir, 'index.html');

    t.after(() => {
        unlinkSync(entry);
        rmdirSync(dir);
    });
    writeFileSync(
        entry,
        `<!doctype html><output id="result">pending</output><script>
        const frame = document.createElement('iframe');
        frame.style.border = '0';
        frame.addEventListener('load', () => {
            const result = document.getElementById('result');
            try {
                (${verify.toString()})(frame);
                result.textContent = 'passed';
            } catch (error) {
                result.textContent = error.message;
            }
        }, { once: true });
        frame.srcdoc = ${fixtureLiteral};
        document.body.append(frame);
    </script>`,
    );

    const result = spawnSync(
        browser,
        [
            '--headless',
            '--disable-gpu',
            '--disable-background-networking',
            '--dump-dom',
            '--virtual-time-budget=3000',
            pathToFileURL(entry).href,
        ],
        { encoding: 'utf8', timeout: 20000, windowsHide: true },
    );

    assert.ifError(result.error);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(
        result.stdout.match(/<output id="result">([^<]*)<\/output>/)?.[1],
        'passed',
    );
};
