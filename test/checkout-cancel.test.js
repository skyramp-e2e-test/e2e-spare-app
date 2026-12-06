// Cancelling orders (docs/spec/shop-v2.md, R5) when the inventory service fails or cannot be reached,
// against a stub inventory service in this process. Run: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

// Stub inventory: counts the units reserved and released per sku; `failNextRelease` makes the next release of a sku answer 500.
const reserved = {};
const released = {};
const failNextRelease = new Set();
const stub = http.createServer((req, res) => {
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', () => {
        const m = req.url.match(/^\/stock\/([^/]+)\/(reserve|release)$/);
        const reply = (status, json) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(json)); };
        if (req.method !== 'POST' || !m) return reply(404, { error: 'not found' });
        const [, sku, action] = m;
        const qty = JSON.parse(body || '{}').qty;
        if (action === 'release' && failNextRelease.delete(sku)) return reply(500, { error: 'boom' });
        const counts = action === 'reserve' ? reserved : released;
        counts[sku] = (counts[sku] || 0) + qty;
        reply(200, {});
    });
});

let cart;
let orders;
test.before(async () => {
    await new Promise((resolve) => stub.listen(0, '127.0.0.1', resolve));
    process.env.INVENTORY_URL = `http://127.0.0.1:${stub.address().port}`; // read by src/checkout.js when it loads
    cart = require('../src/cart');
    orders = require('../src/checkout');
});
test.after(() => { stub.closeAllConnections(); stub.close(); });

const place = async (lines) => {
    const c = cart.create();
    for (const [sku, qty] of lines) cart.addItem(c, sku, qty);
    const r = await orders.checkout(c.id);
    assert.ok(r.order, `checkout failed: ${JSON.stringify(r)}`);
    return r.order;
};

test('a cancel retried after one line failed to release gives each line its units back once', async () => {
    const order = await place([['MUG-1', 2], ['TEE-1', 1]]);
    const mugReservedAtCheckout = reserved['MUG-1'] || 0;
    released['MUG-1'] = 0;
    released['TEE-1'] = 0;
    failNextRelease.add('TEE-1');

    const failed = await orders.cancel(order.id);
    assert.ok(failed.error, 'the first cancel should fail while TEE-1 cannot be released');
    const retried = await orders.cancel(order.id);
    assert.equal(retried.order && retried.order.status, 'cancelled');

    const mugCompensatingReserve = (reserved['MUG-1'] || 0) - mugReservedAtCheckout;
    assert.equal(released['MUG-1'] - mugCompensatingReserve, 2, 'MUG-1 units given back to inventory, net');
    assert.equal(released['TEE-1'], 1);
});

// Last in this file: it shuts the stub inventory down.
test('cancelling while the inventory service cannot be reached answers an error and keeps the order placed', async () => {
    const order = await place([['MUG-1', 1]]);
    stub.closeAllConnections();
    await new Promise((resolve) => stub.close(resolve));

    let r;
    await assert.doesNotReject(async () => { r = await orders.cancel(order.id); });
    assert.ok([502, 503].includes(r.status), `status ${r.status}`);
    assert.equal(typeof r.error, 'string');
    assert.equal(orders.orders.find((o) => o.id === order.id).status, 'placed');
});
