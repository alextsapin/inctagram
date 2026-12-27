export const key = 'inctagram:payment:v4:payment-test';
const createdAt = '2026-01-01T10:00:00Z';

export const plan = {
    id: 2,
    name: 'Plus',
    expTime: 'P1M',
    price: 50,
    type: 'business',
    createdAt,
};
export const active = { businessUntil: '2099-02-17T12:00:00Z', autoRenew: true };
export const methods = [
    { id: 1, method: 'Stripe', createdAt },
    { id: 2, method: 'YooKassa', createdAt },
];
export const pending = {
    planId: 2,
    paymentMethodId: 1,
    orderId: crypto.randomUUID(),
    requestId: crypto.randomUUID(),
    userId: 'payment-test',
    provider: 'stripe',
    autoRenew: false,
};
export const snapshot = {
    orderId: pending.orderId,
    provider: 'stripe',
    currency: 'USD',
    amount: 1000,
    autoRenew: false,
    status: 'pending',
    paymentId: null,
    checkoutUrl: null,
};
export const historyItem = {
    orderId: pending.orderId,
    provider: 'stripe',
    currency: 'USD',
    amount: 1000,
    paymentId: 'charge',
    paymentMethodId: null,
    planId: 2,
    planName: 'Retired',
    status: 'succeeded',
    paidAt: createdAt,
    createdAt,
    test: true,
};

export function billingFixture(send, origin, state = {}) {
    const reset = () =>
        Object.assign(state, {
            plans: [{ ...plan, id: 1, name: 'Trial', expTime: 'PT5M', price: 10 }, plan],
            methods,
            attempts: [],
            purchases: [],
            receipts: [],
            posts: [],
            held: [],
            peak: 0,
            cancellations: [],
            reads: [],
            holdReads: false,
            heldReads: [],
            failCheckout: false,
            liveEvents: false,
            subscription: { autoRenew: false, businessUntil: null },
            creation: {
                ...snapshot,
                checkoutUrl: 'https://checkout.stripe.com.invalid/unsafe',
            },
            checkout: {
                ...snapshot,
                checkoutUrl: 'https://checkout.stripe.com.invalid/unsafe',
            },
            pages: [],
            streams: [],
            status: 202,
            hold: false,
            delay: 0,
            delayMe: 0,
            meSeen: 0,
            events: '',
            keepCheckoutTerms: false,
            failPurchaseProbe: false,
            streamStatuses: [],
            token: 'fixture',
            refreshedToken: null,
            rejectCancel: false,
        });

    if (!state.posts) reset();
    const handle = ({ requestId, request }, me, meStatus = 200) => {
        const { pathname, searchParams } = new URL(request.url);
        const path = pathname.split('/api/v1/billing/')[1];
        const stream = path === 'events';
        const reply = (data, code = 200, extra = []) =>
            send('Fetch.fulfillRequest', {
                requestId,
                responseCode: code,
                responseHeaders: [
                    {
                        name: 'Content-Type',
                        value: stream ? 'text/event-stream' : 'application/json',
                    },
                    {
                        name: 'Access-Control-Allow-Origin',
                        value: request.headers.Origin ?? origin,
                    },
                    { name: 'Access-Control-Allow-Credentials', value: 'true' },
                    {
                        name: 'Access-Control-Allow-Headers',
                        value: 'Content-Type, Authorization, X-Client-IP, X-Receipt-Link',
                    },
                    {
                        name: 'Access-Control-Allow-Methods',
                        value: 'GET, POST, DELETE, OPTIONS',
                    },
                    ...extra,
                ],
                body: Buffer.from(stream ? data : JSON.stringify(data) ?? '').toString(
                    'base64',
                ),
            }).catch(error => {
                // Cancelling a superseded GET or navigating may release the paused CDP request.
                if (
                    !['GET', 'OPTIONS'].includes(request.method) ||
                    !error.message.includes('Invalid InterceptionId')
                )
                    throw error;
            });

        if (request.method === 'OPTIONS') {
            reply('');

            return true;
        }
        if (pathname.endsWith('/auth/refresh')) {
            reply({ accessToken: state.token });
            if (state.refreshedToken) state.token = state.refreshedToken;

            return true;
        }
        if (pathname.endsWith('/auth/me')) {
            state.meSeen += 1;
            const sendMe = () =>
                reply(
                    me
                        ? {
                              ...me,
                              accountType: state.subscription?.businessUntil
                                  ? 'business'
                                  : 'personal',
                              businessUntil: state.subscription?.businessUntil ?? null,
                          }
                        : null,
                    meStatus,
                );

            if (state.delayMe && state.meSeen > 1) setTimeout(sendMe, state.delayMe);
            else sendMe();

            return true;
        }
        if (!path || path === 'profile') return false;
        if (request.method === 'GET') state.reads.push(path);
        if (stream) {
            state.streams.push({
                id: searchParams.get('orderId'),
                auth: request.headers.Authorization ?? request.headers.authorization,
            });
            reply(state.events, state.streamStatuses.shift() ?? 200);
        } else if (path.startsWith('checkout/')) {
            if (state.holdReads) state.heldReads.push(reply);
            else if (state.failCheckout)
                send('Fetch.failRequest', { requestId, errorReason: 'Failed' });
            else reply(state.checkout, state.checkout === null ? 404 : 200);
        } else if (path === 'checkout') {
            const body = JSON.parse(request.postData);

            state.posts.push(body);
            if (!state.keepCheckoutTerms && typeof body.autoRenew === 'boolean') {
                state.creation = { ...state.creation, autoRenew: body.autoRenew };
                state.checkout = { ...state.checkout, autoRenew: body.autoRenew };
            }
            if (state.status === 0)
                send('Fetch.failRequest', { requestId, errorReason: 'Failed' });
            else if (!state.hold) reply(state.creation, state.status);
            else {
                state.held.push((code = state.status) => reply(state.creation, code));
                state.peak = Math.max(state.peak, state.held.length);
            }
        } else if (path === 'subscription/cancel') {
            state.cancellations.push({
                method: request.method,
                body: request.postData,
                release: () => {
                    if (state.rejectCancel) reply({}, 400);
                    else {
                        state.subscription = {
                            ...state.subscription,
                            autoRenew: false,
                        };
                        reply(undefined, 204);
                    }
                },
            });
        } else if (path.startsWith('receipts/'))
            reply(undefined, 204, [
                { name: 'X-Receipt-Link', value: 'https://receipt.example/view' },
            ]);
        else {
            let data = {
                subscription: state.subscription,
                plans: state.plans,
                'payment-methods': state.methods,
                payments: state.attempts,
                purchases: state.purchases,
                receipts: state.receipts,
            }[path];

            if (['payments', 'purchases', 'receipts'].includes(path)) {
                const limit = Number(searchParams.get('limit') ?? 20);
                const offset = Number(searchParams.get('offset') ?? 0);

                state.pages.push({ path, limit, offset });
                if (
                    path === 'purchases' &&
                    state.failPurchaseProbe &&
                    limit === 1 &&
                    offset > 0
                )
                    data = null;
                else if (data) data = data.slice(offset, offset + limit);
            }
            const finish = () => reply(data, data === null ? 503 : 200);

            if (state.delay) setTimeout(finish, state.delay);
            else finish();
        }

        return true;
    };

    return { handle, state, reset };
}
