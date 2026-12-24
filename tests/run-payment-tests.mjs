import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, rm, readFile } from 'node:fs/promises';
import { join, resolve, dirname } from 'node:path';

// Public provider configuration is compiled into Next.js. Keep test origins out
// of the main standalone build and never copy developer environment files.
const root = resolve('.next');

await mkdir(root, { recursive: true });
const fixture = await mkdtemp(join(root, 'payment-suite-'));

try {
    const env = { ...process.env };

    if (process.env.LAYOUT_CHROMIUM_PATH) {
        await Promise.all(
            [
                'app',
                'pages',
                'public',
                'src',
                'package.json',
                'tsconfig.json',
                'next.config.ts',
            ].map(name => cp(name, join(fixture, name), { recursive: true })),
        );
        execFileSync(
            process.execPath,
            [resolve('node_modules/next/dist/bin/next'), 'build'],
            {
                cwd: fixture,
                windowsHide: true,
                stdio: 'inherit',
                env: {
                    ...process.env,
                    NEXT_PUBLIC_API_URL: '',
                    SERVER_API_URL: '',
                    NEXT_PUBLIC_CLIENT_IP_ENABLED: 'false',
                    NEXT_PUBLIC_STRIPE_CHECKOUT_ORIGIN: 'https://checkout.example',
                    NEXT_PUBLIC_YOOKASSA_CHECKOUT_ORIGIN: 'https://yoo.example',
                    BILLING_RECEIPT_ORIGINS: '',
                },
            },
        );
        const { relativeAppDir } = JSON.parse(
            await readFile(join(fixture, '.next/required-server-files.json'), 'utf8'),
        );
        const standalone = join(fixture, '.next/standalone', relativeAppDir);

        await Promise.all(
            ['public', '.next/static'].map(dir =>
                cp(join(fixture, dir), join(standalone, dir), { recursive: true }),
            ),
        );
        env.PAYMENT_TEST_SERVER = join(standalone, 'server.js');
    }
    execFileSync(
        process.execPath,
        [
            '--test',
            '--test-concurrency=1',
            ...['payment', 'payment-abort-browser', 'payment-browser'].map(name =>
                resolve('tests', `${name}.test.mjs`),
            ),
        ],
        { env, windowsHide: true, stdio: 'inherit' },
    );
} finally {
    assert.equal(dirname(resolve(fixture)), root);
    await rm(fixture, { recursive: true, force: true, maxRetries: 6, retryDelay: 100 });
}
