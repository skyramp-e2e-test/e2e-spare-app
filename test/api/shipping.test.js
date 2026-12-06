// GET /api/carts/:id/shipping against the running API (docs/spec/shop-v2.md R2), started with
// `docker compose up` without the carrier profile, so the quote service is not running.
const test = require('node:test');
const assert = require('node:assert/strict');
const { api, newCart } = require('./http');

test('a zip that is not 5 digits gets 400', async () => {
    const id = await newCart(['MUG-1', 1]);
    for (const query of ['?zip=1234', '?zip=123456', '?zip=abcde', '?zip=1234a', '', '?zip=']) {
        const r = await api('GET', `/api/carts/${id}/shipping${query}`);
        assert.deepEqual(r, { status: 400, body: { error: 'zip must be 5 digits' } }, query || '(no zip)');
    }
});

test('an empty cart gets 400', async () => {
    const { body } = await api('POST', '/api/carts');
    assert.deepEqual(await api('GET', `/api/carts/${body.id}/shipping?zip=12345`), { status: 400, body: { error: 'cart is empty' } });
    const id = await newCart(['MUG-1', 1]);
    assert.equal((await api('DELETE', `/api/carts/${id}/items/MUG-1`)).status, 200);
    assert.deepEqual(await api('GET', `/api/carts/${id}/shipping?zip=12345`), { status: 400, body: { error: 'cart is empty' } });
});

test('an unknown cart gets 404 like GET of the cart does', async () => {
    const get = await api('GET', '/api/carts/999999');
    assert.deepEqual(get, { status: 404, body: { error: 'cart not found' } });
    assert.deepEqual(await api('GET', '/api/carts/999999/shipping?zip=12345'), get);
});

test('when the quote service cannot be reached the API answers 503 and keeps answering', async () => {
    const id = await newCart(['MUG-1', 1]);
    const r = await api('GET', `/api/carts/${id}/shipping?zip=12345`);
    assert.deepEqual(r, { status: 503, body: { error: 'shipping quotes are unavailable' } });
    assert.deepEqual(await api('GET', '/health'), { status: 200, body: { status: 'ok' } });
});
