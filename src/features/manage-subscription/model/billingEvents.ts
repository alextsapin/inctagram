import { isAxiosError } from 'axios';

import { instance } from '@/shared/api';

const INITIAL_DELAY = 2000;
const MAX_DELAY = 60000;
const BACKOFF = 2;
const UNAUTHORIZED = 401;
const MAX_FRAME_SIZE = 65536;

// SSE is only a wake-up signal. Never accept a verdict from the stream.
export async function readEvents(
    stream: ReadableStream<Uint8Array>,
    id: string,
    refresh: () => void,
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
            try {
                const event = JSON.parse(payload);

                if (event?.orderId !== undefined && event.orderId !== id) return;
            } catch {
                // Order-scoped streams can also send a plain text notification.
            }
            refresh();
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
    refresh: () => void,
    session: AbortSignal,
): () => void {
    const controller = new AbortController();
    const { signal } = controller;
    let timer: ReturnType<typeof setTimeout>;
    let delay = INITIAL_DELAY;
    const stop = (): void => {
        clearTimeout(timer);
        controller.abort();
        session.removeEventListener('abort', stop);
    };
    const connect = async (): Promise<void> => {
        try {
            const { data, headers } = await instance.get<ReadableStream<Uint8Array>>(
                `/api/v1/billing/subscriptions/${encodeURIComponent(id)}/events`,
                {
                    adapter: 'fetch',
                    responseType: 'stream',
                    signal,
                    headers: { Accept: 'text/event-stream' },
                    fetchOptions: { redirect: 'error', cache: 'no-store' },
                },
            );

            if (!String(headers['content-type']).startsWith('text/event-stream')) {
                await data.cancel();
                throw new Error('Expected SSE');
            }
            if (signal.aborted) return;
            refresh();
            await readEvents(data, id, () => {
                if (!signal.aborted) refresh();
            });
        } catch (error) {
            if (
                signal.aborted ||
                (isAxiosError(error) && error.response?.status === UNAUTHORIZED)
            )
                return;
        }
        if (signal.aborted) return;
        timer = setTimeout(connect, delay);
        delay = Math.min(delay * BACKOFF, MAX_DELAY);
    };

    if (!session.aborted) {
        session.addEventListener('abort', stop, { once: true });
        connect();
    }

    return stop;
}
