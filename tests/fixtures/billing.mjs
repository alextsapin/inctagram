export const key = 'inctagram:payment:v2';
export const plan = {
    id: 2,
    name: 'Weekly',
    amount: 50,
    durationDays: 7,
    currency: 'USD',
};
export const active = {
    planId: 2,
    endsAt: '2099-02-17T12:00:00Z',
    nextPaymentAt: '2099-02-16T12:00:00Z',
    autoRenew: true,
};
export const methods = [{ id: 1, provider: 'stripe' }];
export const pending = {
    planId: 2,
    paymentMethodId: 1,
    orderId: 'resume',
    requestId: crypto.randomUUID(),
    userId: 'payment-test',
};

export function billingFixture(send, origin) {
    const state = {};
    const reset = () =>
        Object.assign(state, {
            plans: [{ ...plan, id: 1, name: 'Day', durationDays: 1, amount: 10 }, plan],
            methods,
            attempts: [],
            purchases: [],
            receipts: [],
            posts: [],
            deletes: [],
            reads: [],
            subscription: null,
            canPurchase: true,
            creation: {
                orderId: 'resume',
                checkoutUrl: 'https://checkout.stripe.com.invalid/unsafe',
            },
            status: 200,
            hold: false,
            delay: 0,
            events: '',
            rejectDelete: false,
        });

    reset();
    const handle = ({ requestId, request }, me, meStatus = 200) => {
        const { pathname } = new URL(request.url);
        const path = pathname.split('/api/v1/billing/')[1];
        const stream = path?.endsWith('/events');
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
        if (pathname.endsWith('/auth/me')) {
            reply(
                me
                    ? {
                          ...me,
                          subscription: state.subscription,
                          canPurchase: state.canPurchase,
                      }
                    : null,
                meStatus,
            );

            return true;
        }
        if (!path || path === 'profile') return false;
        if (request.method === 'GET') state.reads.push(path);
        if (stream) reply(state.events);
        else if (path === 'subscriptions') {
            state.posts.push(JSON.parse(request.postData));
            if (state.status === 0)
                send('Fetch.failRequest', { requestId, errorReason: 'Failed' });
            else if (!state.hold) reply(state.creation, state.status);
        } else if (path === 'auto-renew') {
            state.deletes.push({
                method: request.method,
                body: request.postData,
                release: () => {
                    if (state.rejectDelete) reply({}, 400);
                    else {
                        state.subscription = {
                            ...state.subscription,
                            autoRenew: false,
                            nextPaymentAt: null,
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
            const data = {
                plans: state.plans,
                'payment-methods': state.methods,
                payments: state.attempts,
                purchases: state.purchases,
                receipts: state.receipts,
            }[path];
            const finish = () => reply(data, data === null ? 503 : 200);

            if (state.delay) setTimeout(finish, state.delay);
            else finish();
        }

        return true;
    };

    return { handle, state, reset };
}
