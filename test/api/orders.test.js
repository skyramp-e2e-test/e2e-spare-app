// Checkout, order history, cancelling and inventory stock against the running API and inventory
// (docs/spec/shop-v2.md R1, R4, R5). Every order a test places is cancelled again so its stock goes back.
// The tests here read and change stock, so they stay in this one file (node:test runs a file's tests in order).
const test = require('node:test');
const assert = require('node:assert/strict');
const { api, inventory, newCart, placeOrder, available } = require('./http');

const cancelAll = async (ids) => {
    for (const id of ids) await api('POST', `/api/orders/${id}/cancel`);
};
/** Places an order of the given lines and remembers it for cancelling in t.after. */
async function order(t, ...lines) {
    const r = await placeOrder(await newCart(...lines));
    assert.equal(r.status, 201, JSON.stringify(r.body));
    t.after(() => cancelAll([r.body.id]));
    return r.body;
}
const totalOrders = async () => {
    const { body } = await api('GET', '/api/orders?limit=1');
    return body.orders.length ? Number(body.orders[0].id) : 0;
};
const isRecent = (iso) => !Number.isNaN(Date.parse(iso)) && new Date(Date.parse(iso)).toISOString() === iso
    && Math.abs(Date.now() - Date.parse(iso)) < 60000;

test('an order placed by checkout keeps the cart lines, subtotal, discount and total', async (t) => {
    const id = await newCart(['MUG-1', 5], ['TEE-1', 1]);
    assert.equal((await api('POST', `/api/carts/${id}/promo`, { code: 'SAVE10' })).status, 200);
    const { body: cart } = await api('GET', `/api/carts/${id}`);
    const r = await placeOrder(id);
    assert.equal(r.status, 201);
    t.after(() => cancelAll([r.body.id]));
    const placed = r.body;
    assert.deepEqual(placed.items, cart.items);
    assert.deepEqual([placed.subtotal, placed.discount, placed.total], [cart.subtotal, cart.discount, cart.total]);
    const read = await api('GET', `/api/orders/${placed.id}`);
    assert.deepEqual(read.body.items, cart.items);
    assert.deepEqual([read.body.subtotal, read.body.discount, read.body.total], [cart.subtotal, cart.discount, cart.total]);
    assert.deepEqual(placed.items, [
        { sku: 'MUG-1', qty: 5, unitPrice: 1200, discountPercent: 10, lineTotal: 5400 },
        { sku: 'TEE-1', qty: 1, unitPrice: 2500, discountPercent: 0, lineTotal: 2500 },
    ]);
    assert.deepEqual([placed.subtotal, placed.discount, placed.total], [7900, 790, 7110]);
});

test('GET /api/orders answers {orders} newest first', async (t) => {
    const a = await order(t, ['MUG-1', 1]);
    const b = await order(t, ['MUG-1', 1]);
    const c = await order(t, ['MUG-1', 1]);
    const r = await api('GET', '/api/orders');
    assert.equal(r.status, 200);
    assert.deepEqual(Object.keys(r.body), ['orders']);
    const ids = r.body.orders.map((o) => o.id);
    assert.ok(ids.includes(c.id) && ids.includes(b.id) && ids.includes(a.id), JSON.stringify(ids));
    assert.ok(ids.indexOf(c.id) < ids.indexOf(b.id) && ids.indexOf(b.id) < ids.indexOf(a.id), JSON.stringify(ids));
    for (let i = 1; i < r.body.orders.length; i++) {
        assert.ok(r.body.orders[i - 1].createdAt >= r.body.orders[i].createdAt, `createdAt order at ${i}`);
    }
});

test('without limit, the 20 newest orders are returned', async () => {
    while (await totalOrders() < 21) {
        const r = await placeOrder(await newCart(['MUG-1', 1]));
        assert.equal(r.status, 201);
        await cancelAll([r.body.id]);
    }
    const all = await api('GET', '/api/orders?limit=100');
    const def = await api('GET', '/api/orders');
    assert.equal(def.status, 200);
    assert.equal(def.body.orders.length, 20);
    assert.deepEqual(def.body.orders, all.body.orders.slice(0, 20));
});

test('with limit=n, at most n orders, the newest, are returned', async (t) => {
    await order(t, ['MUG-1', 1]);
    await order(t, ['MUG-1', 1]);
    const mine = await order(t, ['MUG-1', 1]);
    const all = await api('GET', '/api/orders?limit=100');
    const total = Number(all.body.orders[0].id);
    assert.equal(all.status, 200);
    assert.equal(all.body.orders.length, Math.min(total, 100));
    assert.ok(all.body.orders.some((o) => o.id === mine.id));
    const two = await api('GET', '/api/orders?limit=2');
    assert.deepEqual(two.body.orders, all.body.orders.slice(0, 2));
    const one = await api('GET', '/api/orders?limit=1');
    assert.deepEqual(one.body.orders, all.body.orders.slice(0, 1));
});

test('limit must be an integer from 1 to 100; anything else gets 400', async () => {
    assert.equal((await api('GET', '/api/orders?limit=1')).status, 200);
    assert.equal((await api('GET', '/api/orders?limit=100')).status, 200);
    for (const v of ['0', '101', '-1', '2.5', 'abc', '']) {
        const r = await api('GET', `/api/orders?limit=${v}`);
        assert.equal(r.status, 400, `limit=${v}`);
        assert.match(r.body.error, /limit/, `limit=${v}`);
    }
});

test('every order has status placed or cancelled, and createdAt', async () => {
    const r = await placeOrder(await newCart(['MUG-1', 1]));
    assert.equal(r.status, 201);
    const id = r.body.id;
    let cancelled = false;
    try {
        assert.equal(r.body.status, 'placed');
        assert.ok(isRecent(r.body.createdAt), r.body.createdAt);
        const one = await api('GET', `/api/orders/${id}`);
        assert.equal(one.body.status, 'placed');
        assert.equal(one.body.createdAt, r.body.createdAt);
        const list = await api('GET', '/api/orders?limit=100');
        for (const o of list.body.orders) {
            assert.ok(['placed', 'cancelled'].includes(o.status), `order ${o.id} status ${o.status}`);
            assert.ok(!Number.isNaN(Date.parse(o.createdAt)), `order ${o.id} createdAt ${o.createdAt}`);
        }
        assert.equal(list.body.orders.find((o) => o.id === id).status, 'placed');
        assert.equal((await api('POST', `/api/orders/${id}/cancel`)).status, 200);
        cancelled = true;
        assert.equal((await api('GET', `/api/orders/${id}`)).body.status, 'cancelled');
        assert.equal((await api('GET', '/api/orders?limit=100')).body.orders.find((o) => o.id === id).status, 'cancelled');
    } finally {
        if (!cancelled) await cancelAll([id]);
    }
});

test('cancelling a placed order sets it cancelled and gives each line back to inventory', async (t) => {
    const mugs = await available('MUG-1');
    const tees = await available('TEE-1');
    const r = await placeOrder(await newCart(['MUG-1', 2], ['TEE-1', 1]));
    assert.equal(r.status, 201);
    t.after(() => cancelAll([r.body.id]));
    assert.equal(await available('MUG-1'), mugs - 2);
    assert.equal(await available('TEE-1'), tees - 1);
    const c = await api('POST', `/api/orders/${r.body.id}/cancel`);
    assert.equal(c.status, 200);
    assert.equal(c.body.status, 'cancelled');
    assert.equal(c.body.id, r.body.id);
    assert.equal((await api('GET', `/api/orders/${r.body.id}`)).body.status, 'cancelled');
    assert.equal(await available('MUG-1'), mugs);
    assert.equal(await available('TEE-1'), tees);
});

test('cancelling an order twice gets 409 and gives nothing more back', async (t) => {
    const r = await placeOrder(await newCart(['MUG-1', 1]));
    assert.equal(r.status, 201);
    t.after(() => cancelAll([r.body.id]));
    assert.equal((await api('POST', `/api/orders/${r.body.id}/cancel`)).status, 200);
    const mugs = await available('MUG-1');
    assert.deepEqual(await api('POST', `/api/orders/${r.body.id}/cancel`), { status: 409, body: { error: 'order is already cancelled' } });
    assert.equal(await available('MUG-1'), mugs);
    assert.equal((await api('GET', `/api/orders/${r.body.id}`)).body.status, 'cancelled');
});

test('cancelling an unknown order gets 404 like GET of it does', async () => {
    const get = await api('GET', '/api/orders/999999');
    assert.deepEqual(get, { status: 404, body: { error: 'order not found' } });
    assert.deepEqual(await api('POST', '/api/orders/999999/cancel'), get);
});

test('inventory lists all stock at GET /stock', async () => {
    const r = await inventory('GET', '/stock');
    assert.equal(r.status, 200);
    assert.deepEqual(r.body.stock.map((s) => s.sku).sort(), ['CAP-1', 'MUG-1', 'TEE-1']);
    for (const entry of r.body.stock) {
        assert.deepEqual(Object.keys(entry).sort(), ['available', 'sku']);
        assert.deepEqual((await inventory('GET', `/stock/${entry.sku}`)).body, entry);
    }
});

test('inventory release adds units back; refuses a bad qty with 400 and an unknown sku with 404', async () => {
    const before = await available('MUG-1');
    const ok = await inventory('POST', '/stock/MUG-1/release', { qty: 1 });
    try {
        assert.deepEqual(ok, { status: 200, body: { sku: 'MUG-1', released: 1, available: before + 1 } });
        assert.equal(await available('MUG-1'), before + 1);
    } finally {
        if (ok.status === 200) await inventory('POST', '/stock/MUG-1/reserve', { qty: 1 });
    }
    for (const body of [{ qty: 0 }, { qty: -1 }, { qty: 1.5 }, { qty: 'x' }, {}]) {
        const r = await inventory('POST', '/stock/MUG-1/release', body);
        assert.deepEqual(r, { status: 400, body: { error: 'qty must be a positive integer' } }, JSON.stringify(body));
        assert.equal(await available('MUG-1'), before, JSON.stringify(body));
    }
    const get = await inventory('GET', '/stock/NOPE-1');
    assert.deepEqual(get, { status: 404, body: { error: 'unknown sku' } });
    assert.deepEqual(await inventory('POST', '/stock/NOPE-1/release', { qty: 1 }), get);
});

test('checkout reserves stock, answers 201 with the order and empties the cart', async (t) => {
    const mugs = await available('MUG-1');
    const id = await newCart(['MUG-1', 1]);
    const r = await placeOrder(id);
    assert.equal(r.status, 201);
    t.after(() => cancelAll([r.body.id]));
    assert.deepEqual(Object.keys(r.body).sort(), ['cartId', 'createdAt', 'discount', 'id', 'items', 'promo', 'status', 'subtotal', 'total']);
    assert.equal(r.body.cartId, id);
    assert.equal(r.body.status, 'placed');
    assert.deepEqual([r.body.subtotal, r.body.discount, r.body.total, r.body.promo], [1200, 0, 1200, null]);
    assert.equal(await available('MUG-1'), mugs - 1);
    const cart = await api('GET', `/api/carts/${id}`);
    assert.deepEqual(cart.body.items, []);
    assert.equal(cart.body.promo, null);
});
