import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const { createHandler } = require('../../netlify/functions/get-association-account.js');

function createHarness({
    uid = 'customer-a',
    authError = null,
    wallet = {
        balances: { 'treino-freitas': '25', 'modo-liga': 5, unrelated: 999 },
        lots: { private: true },
    },
    orders = [
        {
            program: 'treino-freitas',
            planId: 'bronze',
            planName: 'Bronze',
            credits: 10,
            amountCents: 890,
            createdAtMs: 100,
            status: 'paid',
            paymentId: 'private-payment-id',
        },
        {
            program: 'modo-liga',
            planId: 'bronze',
            planName: 'Bronze',
            credits: 5,
            amountCents: 1350,
            createdAtMs: 200,
            status: 'paid',
        },
        {
            program: 'treino-freitas',
            planId: 'gold',
            planName: 'Gold',
            credits: 50,
            amountCents: 4290,
            createdAtMs: 300,
            status: 'pending',
        },
    ],
} = {}) {
    const calls = { walletUid: null, orderUserId: null, orderReads: 0 };
    const db = {
        collection(name) {
            if (name === 'association_wallets') {
                return {
                    doc(id) {
                        calls.walletUid = id;
                        return { get: async () => ({ exists: Boolean(wallet), data: () => wallet }) };
                    },
                };
            }
            assert.equal(name, 'association_orders');
            return {
                where(field, operator, value) {
                    assert.equal(field, 'userId');
                    assert.equal(operator, '==');
                    calls.orderUserId = value;
                    return {
                        get: async () => {
                            calls.orderReads += 1;
                            return { docs: orders.map((row, index) => ({ id: `order-${index}`, data: () => row })) };
                        },
                    };
                },
            };
        },
    };
    const handler = createHandler({
        getAdminFn: () => ({ firestore: () => db }),
        verifyFirebaseUserFn: async () => {
            if (authError) throw authError;
            return { uid };
        },
    });
    return { handler, calls };
}

test('association account requires POST and authentication', async () => {
    const { handler, calls } = createHarness({
        authError: Object.assign(new Error('Authentication required'), { statusCode: 401 }),
    });
    const method = await handler({ httpMethod: 'GET' });
    assert.equal(method.statusCode, 405);
    const unauthenticated = await handler({ httpMethod: 'POST', body: '{}' });
    assert.equal(unauthenticated.statusCode, 401);
    assert.equal(calls.walletUid, null);
});

test('association account returns only the signed-in user wallet and paid orders', async () => {
    const { handler, calls } = createHarness();
    const response = await handler({
        httpMethod: 'POST',
        body: JSON.stringify({ includeOrders: true }),
    });
    const body = JSON.parse(response.body);
    assert.equal(response.statusCode, 200);
    assert.equal(calls.walletUid, 'customer-a');
    assert.equal(calls.orderUserId, 'customer-a');
    assert.deepEqual(body.wallet.balances, { 'treino-freitas': 25, 'modo-liga': 5 });
    assert.deepEqual(body.orders.map(order => order.planName), ['Bronze', 'Bronze']);
    assert.deepEqual(body.orders.map(order => order.createdAtMs), [200, 100]);
    assert.equal(JSON.stringify(body).includes('private-payment-id'), false);
});

test('association account skips purchase-history reads when only balance is needed', async () => {
    const { handler, calls } = createHarness();
    const response = await handler({ httpMethod: 'POST', body: '{}' });
    const body = JSON.parse(response.body);
    assert.equal(response.statusCode, 200);
    assert.deepEqual(body.wallet.balances, { 'treino-freitas': 25, 'modo-liga': 5 });
    assert.equal('orders' in body, false);
    assert.equal(calls.orderReads, 0);
});
