// The stack `docker compose up --build` starts by default (no carrier profile, no CARRIER_API_KEY):
// inventory and api serve real data, and the shipping quote service is not started.
const test = require('node:test');
const assert = require('node:assert/strict');
const { api, inventory } = require('./http');
const { refused } = require('../ports');

const SHIPPING_PORT = 4100;

test('docker compose up starts inventory and api with real data, and no shipping service', async () => {
    const stock = await inventory('GET', '/stock/MUG-1');
    assert.equal(stock.status, 200);
    assert.equal(stock.body.sku, 'MUG-1');
    assert.equal(typeof stock.body.available, 'number');
    const created = await api('POST', '/api/carts');
    assert.equal(created.status, 201);
    assert.deepEqual(await api('GET', `/api/carts/${created.body.id}`), { status: 200, body: created.body });
    assert.equal(await refused(SHIPPING_PORT), true, `something listens on port ${SHIPPING_PORT}`);
});
