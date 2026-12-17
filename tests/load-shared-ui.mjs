import { existsSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';

import * as sass from 'sass';
import ts from 'typescript';

export const src = new URL('../src/', import.meta.url);
const sharedUi = new URL('shared/ui/', src);

export const sassOptions = {
    importers: [
        {
            findFileUrl: specifier =>
                specifier.startsWith('@/') ? new URL(specifier.slice(2), src) : null,
        },
    ],
};

// Render the production components with their Sass in the isolated browser fixture.
export const loadSharedUi = async (...paths) => {
    const stylesheets = [];
    const hooks = registerHooks({
        resolve(specifier, context, nextResolve) {
            if (
                context.parentURL?.startsWith(sharedUi.href) &&
                specifier.startsWith('.')
            ) {
                const resolved = new URL(specifier, context.parentURL);
                const source = ['.ts', '.tsx', '/index.ts']
                    .map(extension => new URL(resolved.href + extension))
                    .find(file => existsSync(file));

                if (source) return { url: source.href, shortCircuit: true };
            }

            return nextResolve(specifier, context);
        },
        load(url, context, nextLoad) {
            if (!url.startsWith(sharedUi.href)) return nextLoad(url, context);

            const file = new URL(url);

            if (url.endsWith('.module.scss')) {
                const { css } = sass.compile(fileURLToPath(file), sassOptions);
                const classes = Object.fromEntries(
                    Array.from(
                        css.matchAll(/\.([a-z][\w-]*)(?=[\s:),.{])/g),
                        ([, name]) => [name, name],
                    ),
                );

                stylesheets.push(css);

                return {
                    format: 'module',
                    source: `export default ${JSON.stringify(classes)};`,
                    shortCircuit: true,
                };
            }

            const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
                fileName: fileURLToPath(file),
                compilerOptions: {
                    jsx: ts.JsxEmit.ReactJSX,
                    module: ts.ModuleKind.ESNext,
                },
            });

            return { format: 'module', source: outputText, shortCircuit: true };
        },
    });

    try {
        const modules = await Promise.all(
            paths.map(path => import(new URL(path, sharedUi))),
        );

        return { modules, stylesheets };
    } finally {
        hooks.deregister();
    }
};
