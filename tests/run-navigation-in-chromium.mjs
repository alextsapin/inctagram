import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

export const waitFor = async (check, description, deadline = Date.now() + 10_000) => {
    const result = await check();

    if (result) return result;

    assert.ok(Date.now() < deadline, `Timed out waiting for ${description}`);
    await delay(50);

    return waitFor(check, description, deadline);
};

export const runNavigationInChromium = async (t, executable) => {
    const tempRoot = resolve(tmpdir());
    const profile = await mkdtemp(join(tempRoot, 'inctagram-navigation-'));
    const browser = spawn(
        executable,
        [
            '--headless',
            '--disable-gpu',
            '--disable-background-networking',
            '--remote-debugging-port=0',
            `--user-data-dir=${profile}`,
            'about:blank',
        ],
        { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true },
    );
    let stderr = '';
    let browserError;
    const sockets = [];

    browser.stderr.on('data', chunk => {
        stderr += chunk;
    });
    browser.on('error', error => {
        browserError = error;
    });

    t.after(async () => {
        sockets.forEach(socket => socket.close());
        if (browser.pid && browser.exitCode === null && browser.signalCode === null) {
            const exited = once(browser, 'exit');

            browser.kill();
            await exited;
        }

        assert.equal(dirname(resolve(profile)), tempRoot);
        await rm(profile, {
            recursive: true,
            force: true,
            maxRetries: 6,
            retryDelay: 100,
        });
    });

    const port = await waitFor(() => {
        assert.ifError(browserError);

        return stderr.match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)/)?.[1];
    }, 'Chromium debugging port');
    const page = await waitFor(async () => {
        const targets = await fetch(`http://127.0.0.1:${port}/json/list`).then(response =>
            response.json(),
        );

        return targets.find(target => target.type === 'page');
    }, 'Chromium page');

    const main = await connectPage(page.webSocketDebuggerUrl, sockets);
    const openTab = async () => {
        const { targetId } = await main.send('Target.createTarget', {
            url: 'about:blank',
            background: true,
        });
        const peer = await waitFor(async () => {
            const targets = await fetch(`http://127.0.0.1:${port}/json/list`).then(
                response => response.json(),
            );

            return targets.find(target => target.id === targetId);
        }, 'second Chromium tab');
        const connection = await connectPage(peer.webSocketDebuggerUrl, sockets);

        return {
            ...connection,
            close: () => main.send('Target.closeTarget', { targetId }),
        };
    };

    return { ...main, openTab };
};
async function connectPage(url, sockets) {
    const socket = new WebSocket(url);

    sockets.push(socket);
    await once(socket, 'open');

    let commandId = 0;
    const commands = new Map();
    const send = (method, params = {}) =>
        new Promise((resolveCommand, reject) => {
            commandId += 1;
            commands.set(commandId, { resolveCommand, reject });
            socket.send(JSON.stringify({ id: commandId, method, params }));
        });
    const listeners = new Map();

    socket.addEventListener('message', ({ data }) => {
        const message = JSON.parse(data);

        if (!message.id) {
            listeners.get(message.method)?.(message.params);

            return;
        }

        const task = commands.get(message.id);

        commands.delete(message.id);
        if (message.error) task.reject(new Error(message.error.message));
        else task.resolveCommand(message.result);
    });

    const evaluate = async expression => {
        const { result, exceptionDetails } = await send('Runtime.evaluate', {
            expression,
            returnByValue: true,
        });

        assert.ok(!exceptionDetails, exceptionDetails?.exception?.description);

        return result.value;
    };

    return { send, evaluate, on: (event, listener) => listeners.set(event, listener) };
}
