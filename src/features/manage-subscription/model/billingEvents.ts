import { isAxiosError } from 'axios';

import { getAccessToken, refreshAccessToken, instance } from '@/shared/api';

const INITIAL_DELAY = 2000;
const MAX_DELAY = 60000;
const BACKOFF = 2;
const UNAUTHORIZED = 401;
const MAX_FRAME_SIZE = 65536;

export async function readEvents(
    stream: ReadableStream<Uint8Array>,
    id: string,
    onData: (value: unknown) => void,
): Promise<void> {
    const reader = stream.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let lines: string[] = [];
    let size = 0;
    const line = (value: string): void => {
        if (!value) {
            const payload = lines.join('\n');

            lines = [];
            size = 0;
            if (!payload) return;
            let event: unknown;

            try {
                event = JSON.parse(payload);
            } catch {
                return;
            }
            if (
                typeof event === 'object' &&
                event &&
                'orderId' in event &&
                event.orderId === id
            )
                onData(event);
        } else if (value.startsWith('data:') || value === 'data') {
            const data = value.slice('data:'.length).replace(/^ /, '');

            size += value.length;
            if (size > MAX_FRAME_SIZE) throw new Error('Oversized SSE event');
            lines.push(data);
        }
    };

    try {
        // The next chunk depends on the incomplete line left by its predecessor.
        for (;;) {
            // eslint-disable-next-line no-await-in-loop
            const { value, done } = await reader.read();

            if (done) {
                if (buffer === '\r') line('');

                return;
            }
            buffer += decoder.decode(value, { stream: true });
            const chunks = buffer.split(/\r\n|\r(?!$)|\n/);

            buffer = chunks.pop() ?? '';
            chunks.forEach(line);
            if (buffer.length > MAX_FRAME_SIZE) throw new Error('Oversized SSE line');
        }
    } finally {
        await reader.cancel();
    }
}

export function observeCheckout(
    id: string,
    onData: (value: unknown) => void,
    reconcile: () => void,
    session: AbortSignal,
    unauthorized?: (error: Error) => void,
): () => void {
    let stopped = false;
    let controller: AbortController | undefined;
    let timer: ReturnType<typeof setTimeout>;
    let delay = INITIAL_DELAY;
    let connected = false;
    const stop = (): void => {
        stopped = true;
        clearTimeout(timer);
        controller?.abort();
        session.removeEventListener('abort', stop);
    };
    const connect = async (): Promise<void> => {
        if (stopped) return;
        controller = new AbortController();
        const { signal } = controller;
        let rotate = false;
        let rotation: ReturnType<typeof setTimeout> | undefined;

        try {
            const token = getAccessToken() ?? (await refreshAccessToken());

            if (stopped) return;
            if (!token) {
                stop();
                unauthorized?.(new Error('Missing access token'));

                return;
            }
            const { data, headers } = await instance.get<ReadableStream<Uint8Array>>(
                `/api/v1/billing/events?orderId=${encodeURIComponent(id)}`,
                {
                    adapter: 'fetch',
                    responseType: 'stream',
                    signal,
                    headers: {
                        Accept: 'text/event-stream',
                        Authorization: `Bearer ${token}`,
                    },
                    fetchOptions: { redirect: 'error', cache: 'no-store' },
                },
            );

            if (!String(headers['content-type']).startsWith('text/event-stream')) {
                await data.cancel();
                throw new Error('Expected SSE');
            }
            if (stopped) return;
            if (connected) reconcile();
            connected = true;
            rotation = setTimeout(() => {
                rotate = true;
                controller?.abort();
            }, MAX_DELAY);
            await readEvents(data, id, value => {
                if (!signal.aborted && !stopped) onData(value);
            });
        } catch (error) {
            if (stopped) return;
            if (isAxiosError(error) && error.response?.status === UNAUTHORIZED) {
                stop();
                unauthorized?.(error);

                return;
            }
        } finally {
            clearTimeout(rotation);
        }
        if (stopped) return;
        if (rotate) delay = INITIAL_DELAY;
        timer = setTimeout(connect, rotate ? 0 : delay);
        if (!rotate) delay = Math.min(delay * BACKOFF, MAX_DELAY);
    };

    if (!session.aborted) {
        session.addEventListener('abort', stop, { once: true });
        connect();
    }

    return stop;
}
