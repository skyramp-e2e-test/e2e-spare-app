// Shipping quotes through the running API (R2). Needs the shop running with the carrier's quote service:
// docker compose --profile carrier up --build. Run: node --test test/api/
const test = require('node:test');
const assert = require('node:assert/strict');
const { api, shippingService, cartWith } = require('./http');

const quote = (id, query = '?zip=12345') => api('GET', `/api/carts/${id}/shipping${query}`);

test('the carrier quote service is up on its own port', async () => {
    assert.deepEqual(await shippingService('GET', '/health'), { status: 200, body: { status: 'ok' } });
    const r = await shippingService('GET', '/quote?zip=12345&grams=350');
    assert.equal(r.status, 200);
    assert.equal(r.body.cents, 599);
});

test('a valid zip on a cart with items answers the quote from the carrier service', async () => {
    const id = await cartWith(['MUG-1', 1]);
    const one = await quote(id);
    assert.equal(one.status, 200);
    assert.equal(typeof one.body.carrier, 'string');
    assert.ok(one.body.carrier.length > 0);
    assert.deepEqual({ ...one.body, carrier: 'x' }, { cartId: id, zip: '12345', grams: 350, carrier: 'x', cents: 599 });

    await api('POST', `/api/carts/${id}/items`, { sku: 'MUG-1', qty: 1 });
    await api('POST', `/api/carts/${id}/items`, { sku: 'TEE-1', qty: 1 });
    const more = await quote(id);
    assert.equal(more.status, 200);
    assert.deepEqual([more.body.grams, more.body.cents], [900, 699]);
});

test('the price adds 100 for each started 500 g', async () => {
    const id = await cartWith(['TEE-1', 1], ['CAP-1', 2]);
    const exact = await quote(id);
    assert.deepEqual([exact.status, exact.body.grams, exact.body.cents], [200, 500, 599]);
    await api('POST', `/api/carts/${id}/items`, { sku: 'CAP-1', qty: 1 });
    const over = await quote(id);
    assert.deepEqual([over.status, over.body.grams, over.body.cents], [200, 650, 699]);
    const mugs = await quote(await cartWith(['MUG-1', 3]));
    assert.deepEqual([mugs.status, mugs.body.grams, mugs.body.cents], [200, 1050, 799]);
});

test('a zip that is not 5 digits gets 400', async () => {
    const id = await cartWith(['MUG-1', 1]);
    for (const query of ['?zip=1234', '?zip=123456', '?zip=abcde', '?zip=1234a', '', '?zip=']) {
        const r = await quote(id, query);
        assert.equal(r.status, 400, `shipping${query}`);
        assert.match(r.body.error, /zip/);
    }
});

test('an empty cart gets 400', async () => {
    const fresh = await quote(await cartWith());
    assert.equal(fresh.status, 400);
    assert.deepEqual(fresh.body, { error: 'cart is empty' });
    const id = await cartWith(['MUG-1', 1]);
    assert.equal((await api('DELETE', `/api/carts/${id}/items/MUG-1`)).status, 200);
    const emptied = await quote(id);
    assert.equal(emptied.status, 400);
    assert.deepEqual(emptied.body, { error: 'cart is empty' });
});

test('an unknown cart gets the same 404 as reading it', async () => {
    const quoted = await quote('999999');
    const read = await api('GET', '/api/carts/999999');
    assert.equal(quoted.status, 404);
    assert.deepEqual(quoted.body, { error: 'cart not found' });
    assert.deepEqual([quoted.status, quoted.body], [read.status, read.body]);
});
