// Checkout, order history and cancelling orders through the running API and inventory service (R1, R4, R5, R8, R9).
// Needs the shop running: docker compose up --build. Inventory stock is shared, so every order placed here is
// cancelled again and stock is checked by how much it moved. Run: node --test test/api/
const test = require('node:test');
const assert = require('node:assert/strict');
const { api, inventory, cartWith, available } = require('./http');

const placed = [];
async function placeOrder(...lines) {
    const cartId = await cartWith(...lines);
    const r = await api('POST', '/api/checkout', { cartId });
    assert.equal(r.status, 201, `checkout answered ${r.status} ${JSON.stringify(r.body)}`);
    placed.push(r.body.id);
    return r.body;
}
const cancel = (id) => api('POST', `/api/orders/${id}/cancel`);

// Give back the stock of any order this file placed and left placed (a test that failed half way).
test.after(async () => {
    for (const id of placed) {
        const r = await api('GET', `/api/orders/${id}`);
        if (r.body.status === 'placed') await cancel(id);
    }
});

test('checkout of a cart with stock answers the order and reserves its units', async () => {
    const before = await available('MUG-1');
    const cartId = await cartWith(['MUG-1', 2]);
    const r = await api('POST', '/api/checkout', { cartId });
    assert.equal(r.status, 201);
    placed.push(r.body.id);
    assert.equal(typeof r.body.id, 'string');
    assert.equal(r.body.cartId, cartId);
    assert.equal(r.body.status, 'placed');
    assert.deepEqual(r.body.items, [{ sku: 'MUG-1', qty: 2, unitPrice: 1200, discountPercent: 0, lineTotal: 2400 }]);
    assert.deepEqual([r.body.subtotal, r.body.discount, r.body.total], [2400, 0, 2400]);
    assert.equal(await available('MUG-1'), before - 2);
    assert.equal((await cancel(r.body.id)).status, 200);
});

test('an order keeps the lines, subtotal, discount and total the cart had', async () => {
    const cartId = await cartWith(['MUG-1', 5]);
    assert.equal((await api('POST', `/api/carts/${cartId}/promo`, { code: 'SAVE10' })).status, 200);
    const saved = (await api('GET', `/api/carts/${cartId}`)).body;
    const r = await api('POST', '/api/checkout', { cartId });
    assert.equal(r.status, 201);
    placed.push(r.body.id);
    try {
        for (const order of [r.body, (await api('GET', `/api/orders/${r.body.id}`)).body]) {
            assert.deepEqual(order.items, saved.items);
            assert.deepEqual([order.subtotal, order.discount, order.total], [saved.subtotal, saved.discount, saved.total]);
            assert.deepEqual(order.items, [{ sku: 'MUG-1', qty: 5, unitPrice: 1200, discountPercent: 10, lineTotal: 5400 }]);
            assert.deepEqual([order.subtotal, order.discount, order.total], [5400, 540, 4860]);
        }
    } finally {
        assert.equal((await cancel(r.body.id)).status, 200);
    }
});

test('GET /api/orders/:id returns the order; an unknown id gets 404', async () => {
    const order = await placeOrder(['MUG-1', 1]);
    const read = await api('GET', `/api/orders/${order.id}`);
    assert.equal(read.status, 200);
    assert.deepEqual(read.body, order);
    const unknown = await api('GET', '/api/orders/999999');
    assert.deepEqual([unknown.status, unknown.body], [404, { error: 'order not found' }]);
    assert.equal((await cancel(order.id)).status, 200);
});

test('GET /api/orders answers the orders newest first', async () => {
    const a = await placeOrder(['MUG-1', 1]);
    const b = await placeOrder(['MUG-1', 1]);
    const r = await api('GET', '/api/orders');
    assert.equal(r.status, 200);
    assert.deepEqual(Object.keys(r.body), ['orders']);
    const ids = r.body.orders.map((o) => o.id);
    assert.equal(ids[0], b.id);
    assert.ok(ids.indexOf(b.id) < ids.indexOf(a.id) && ids.includes(a.id), `B ${b.id} before A ${a.id} in ${ids}`);
    const times = r.body.orders.map((o) => Date.parse(o.createdAt));
    for (let i = 1; i < times.length; i++) assert.ok(times[i - 1] >= times[i], `createdAt order at ${i}`);
    assert.equal((await cancel(a.id)).status, 200);
    assert.equal((await cancel(b.id)).status, 200);
});

test('GET /api/orders answers at most limit orders, 20 by default', async () => {
    let total = (await api('GET', '/api/orders?limit=100')).body.orders.length;
    let latest;
    do {
        latest = await placeOrder(['MUG-1', 1]);
        assert.equal((await cancel(latest.id)).status, 200);
        total += 1;
    } while (total < 21);
    const all = (await api('GET', '/api/orders?limit=100')).body.orders;
    const byDefault = await api('GET', '/api/orders');
    assert.equal(byDefault.status, 200);
    assert.equal(byDefault.body.orders.length, 20);
    assert.deepEqual(byDefault.body.orders.map((o) => o.id), all.slice(0, 20).map((o) => o.id));
    assert.equal(byDefault.body.orders[0].id, latest.id);
    const one = await api('GET', '/api/orders?limit=1');
    assert.deepEqual(one.body.orders.map((o) => o.id), [latest.id]);
    assert.equal(all.length, Math.min(Number(all[0].id), 100));
});

test('limit must be an integer from 1 to 100', async () => {
    for (const ok of ['1', '100']) assert.equal((await api('GET', `/api/orders?limit=${ok}`)).status, 200, `limit=${ok}`);
    for (const bad of ['0', '101', '-1', '1.5', 'abc', '']) {
        const r = await api('GET', `/api/orders?limit=${bad}`);
        assert.equal(r.status, 400, `limit=${bad}`);
        assert.equal(typeof r.body.error, 'string');
    }
});

test('every order has status and createdAt, and cancelling changes only its status', async () => {
    const order = await placeOrder(['MUG-1', 1]);
    assert.equal(order.status, 'placed');
    assert.match(order.createdAt, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/);
    assert.ok(!Number.isNaN(Date.parse(order.createdAt)));
    const listed = (await api('GET', '/api/orders?limit=100')).body.orders.find((o) => o.id === order.id);
    assert.deepEqual([listed.status, listed.createdAt], ['placed', order.createdAt]);
    assert.equal((await cancel(order.id)).status, 200);
    const read = (await api('GET', `/api/orders/${order.id}`)).body;
    assert.deepEqual([read.status, read.createdAt], ['cancelled', order.createdAt]);
    const relisted = (await api('GET', '/api/orders?limit=100')).body.orders.find((o) => o.id === order.id);
    assert.deepEqual([relisted.status, relisted.createdAt], ['cancelled', order.createdAt]);
});

test('cancelling a placed order answers it cancelled, and reads show it cancelled', async () => {
    const order = await placeOrder(['MUG-1', 2]);
    const r = await cancel(order.id);
    assert.equal(r.status, 200);
    assert.equal(r.body.id, order.id);
    assert.equal(r.body.status, 'cancelled');
    assert.equal((await api('GET', `/api/orders/${order.id}`)).body.status, 'cancelled');
});

test('cancelling gives each line its units back in the inventory service', async () => {
    const mug = await available('MUG-1');
    const tee = await available('TEE-1');
    const order = await placeOrder(['MUG-1', 2], ['TEE-1', 1]);
    assert.deepEqual([await available('MUG-1'), await available('TEE-1')], [mug - 2, tee - 1]);
    assert.equal((await cancel(order.id)).status, 200);
    assert.deepEqual([await available('MUG-1'), await available('TEE-1')], [mug, tee]);
    const listed = (await inventory('GET', '/stock')).body.stock;
    assert.deepEqual(listed.filter((s) => s.sku !== 'CAP-1'), [{ sku: 'MUG-1', available: mug }, { sku: 'TEE-1', available: tee }]);
});

test('cancelling an order twice gets 409 and gives no stock back the second time', async () => {
    const order = await placeOrder(['MUG-1', 1]);
    assert.equal((await cancel(order.id)).status, 200);
    const mug = await available('MUG-1');
    const again = await cancel(order.id);
    assert.equal(again.status, 409);
    assert.equal(typeof again.body.error, 'string');
    assert.equal(await available('MUG-1'), mug);
    assert.equal((await api('GET', `/api/orders/${order.id}`)).body.status, 'cancelled');
});

test('two cancels of the same order sent together give its stock back once', async () => {
    const mug = await available('MUG-1');
    const tee = await available('TEE-1');
    const order = await placeOrder(['MUG-1', 2], ['TEE-1', 1]);
    let after;
    try {
        const statuses = (await Promise.all([cancel(order.id), cancel(order.id)])).map((r) => r.status).sort();
        after = [await available('MUG-1'), await available('TEE-1')];
        assert.deepEqual(statuses, [200, 409]);
        assert.deepEqual(after, [mug, tee]);
        assert.equal((await api('GET', `/api/orders/${order.id}`)).body.status, 'cancelled');
    } finally {
        // Take back any units released twice, so other tests see the stock they started with.
        if (after && after[0] > mug) await inventory('POST', '/stock/MUG-1/reserve', { qty: after[0] - mug });
        if (after && after[1] > tee) await inventory('POST', '/stock/TEE-1/reserve', { qty: after[1] - tee });
    }
});

test('an unknown order gets the same 404 to cancel as to read', async () => {
    const cancelled = await cancel('999999');
    const read = await api('GET', '/api/orders/999999');
    assert.deepEqual([cancelled.status, cancelled.body], [404, { error: 'order not found' }]);
    assert.deepEqual([cancelled.status, cancelled.body], [read.status, read.body]);
});

test('the inventory service lists all stock at GET /stock', async () => {
    const r = await inventory('GET', '/stock');
    assert.equal(r.status, 200);
    assert.deepEqual(r.body.stock.map((s) => s.sku), ['MUG-1', 'TEE-1', 'CAP-1']);
    for (const s of r.body.stock) assert.deepEqual(s, { sku: s.sku, available: await available(s.sku) });
});

test('inventory release adds qty to available; unknown sku 404; a bad qty 400 changes nothing', async () => {
    const before = await available('MUG-1');
    const r = await inventory('POST', '/stock/MUG-1/release', { qty: 1 });
    try {
        assert.deepEqual([r.status, r.body], [200, { sku: 'MUG-1', released: 1, available: before + 1 }]);
        assert.equal(await available('MUG-1'), before + 1);
        assert.equal((await inventory('POST', '/stock/NOPE-1/release', { qty: 1 })).status, 404);
        for (const body of [{ qty: 0 }, { qty: -1 }, { qty: 1.5 }, {}]) {
            assert.equal((await inventory('POST', '/stock/MUG-1/release', body)).status, 400, JSON.stringify(body));
        }
        assert.equal(await available('MUG-1'), before + 1);
    } finally {
        if (r.status === 200) await inventory('POST', '/stock/MUG-1/reserve', { qty: 1 });
    }
});
