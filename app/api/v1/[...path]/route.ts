import { HttpStatusCode } from 'axios';

import { requestServerApi } from '@/shared/api/server';

function safeReceipt(raw: string | null): string | null {
    if (!raw) return null;
    try {
        const url = new URL(raw);
        const origins = (process.env.BILLING_RECEIPT_ORIGINS ?? '')
            .split(',')
            .map(origin => origin.trim());

        return url.protocol === 'https:' &&
            !url.username &&
            !url.password &&
            origins.some(origin => !/\*/.test(origin) && origin === url.origin)
            ? url.href
            : null;
    } catch {
        return null;
    }
}
const UPSTREAM_TIMEOUT_MS = 30_000;
const METHODS_WITHOUT_BODY = new Set(['GET', 'HEAD']);
const FORWARDED_REQUEST_HEADERS = [
    'accept',
    'accept-language',
    'authorization',
    'content-type',
    'cookie',
    'user-agent',
    'x-recaptcha-token',
    'x-recaptcha-type',
];
const HOP_BY_HOP_HEADERS = [
    'connection',
    'keep-alive',
    'proxy-authenticate',
    'proxy-authorization',
    'te',
    'trailer',
    'transfer-encoding',
    'upgrade',
];

type ApiRouteContext = {
    params: Promise<{ path: string[] }>;
};

const createUpstreamHeaders = (request: Request): Headers => {
    const headers = new Headers();

    FORWARDED_REQUEST_HEADERS.forEach(name => {
        const value = request.headers.get(name);

        if (value) headers.set(name, value);
    });

    const clientIpHeader = process.env.NEXT_PUBLIC_CLIENT_IP_HEADER;
    const clientIp = clientIpHeader ? request.headers.get(clientIpHeader) : null;

    if (clientIpHeader && clientIp) {
        headers.set(clientIpHeader, clientIp);
    }

    return headers;
};

const createClientHeaders = (headers: Headers, setCookies: string[]): Headers => {
    const clientHeaders = new Headers(headers);

    HOP_BY_HOP_HEADERS.forEach(header => clientHeaders.delete(header));
    clientHeaders.delete('set-cookie');

    setCookies.forEach(cookie => {
        const hostOnlyCookie = cookie.replace(/;\s*Domain=[^;]+/gi, '');

        clientHeaders.append('set-cookie', hostOnlyCookie);
    });

    return clientHeaders;
};

const proxyApiRequest = async (
    request: Request,
    context: ApiRouteContext,
): Promise<Response> => {
    const apiUrl = process.env.SERVER_API_URL;

    if (!apiUrl) {
        return Response.json({ error: 'Backend is not configured' }, { status: 503 });
    }

    try {
        const { path } = await context.params;
        const requestUrl = new URL(request.url);
        const encodedPath = path.map(segment => encodeURIComponent(segment)).join('/');
        const upstreamUrl = new URL(`/api/v1/${encodedPath}${requestUrl.search}`, apiUrl);
        const body = METHODS_WITHOUT_BODY.has(request.method)
            ? undefined
            : Buffer.from(await request.arrayBuffer());

        const receipt =
            request.method === 'GET' &&
            /^\/api\/v1\/billing\/receipts\/[^/]+$/.test(upstreamUrl.pathname);

        if (
            receipt &&
            (!request.headers.has('x-receipt-link') ||
                !request.headers.get('authorization')?.startsWith('Bearer '))
        )
            return new Response(null, {
                status: 401,
                headers: { 'Cache-Control': 'no-store' },
            });
        if (
            request.method === 'GET' &&
            upstreamUrl.pathname === '/api/v1/billing/events'
        ) {
            const stream = await fetch(upstreamUrl, {
                headers: createUpstreamHeaders(request),
                signal: request.signal,
                redirect: 'error',
                cache: 'no-store',
            });

            return new Response(stream.body, {
                status: stream.status,
                headers: {
                    'Content-Type':
                        stream.headers.get('content-type') ?? 'application/octet-stream',
                    'Cache-Control': 'private, no-store, no-transform',
                    'X-Accel-Buffering': 'no',
                },
            });
        }
        const signal = AbortSignal.any([
            request.signal,
            AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
        ]);
        const upstream = await requestServerApi(upstreamUrl, {
            body,
            headers: createUpstreamHeaders(request),
            method: request.method,
            signal,
        });

        if (receipt) {
            const location =
                upstream.status === HttpStatusCode.Found
                    ? safeReceipt(upstream.headers.get('location'))
                    : null;

            if (!location)
                return new Response(null, {
                    status:
                        upstream.status >= HttpStatusCode.BadRequest
                            ? upstream.status
                            : HttpStatusCode.BadGateway,
                    headers: { 'Cache-Control': 'private, no-store' },
                });

            return new Response(null, {
                status: 204,
                headers: {
                    'X-Receipt-Link': location,
                    'Cache-Control': 'private, no-store',
                },
            });
        }
        const responseBody =
            upstream.body.byteLength > 0 ? Uint8Array.from(upstream.body).buffer : null;

        const headers = createClientHeaders(upstream.headers, upstream.setCookies);

        if (upstreamUrl.pathname.startsWith('/api/v1/billing/'))
            headers.set('Cache-Control', 'private, no-store');

        return new Response(responseBody, {
            headers,
            status: upstream.status,
            statusText: upstream.statusText,
        });
    } catch (error) {
        // eslint-disable-next-line no-console
        console.error('[API proxy] Upstream request failed', {
            errorName: error instanceof Error ? error.name : 'UnknownError',
            errorMessage: error instanceof Error ? error.message : String(error),
        });

        return Response.json({ error: 'Backend is unavailable' }, { status: 502 });
    }
};

export const GET = proxyApiRequest;
export const POST = proxyApiRequest;
export const PUT = proxyApiRequest;
export const PATCH = proxyApiRequest;
export const DELETE = proxyApiRequest;
export const HEAD = proxyApiRequest;
export const OPTIONS = proxyApiRequest;
