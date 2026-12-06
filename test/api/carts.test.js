// Carts through the running API: quantity pricing (R1), promo codes on it, changing a line's quantity (R3).
// Needs the shop running: docker compose up --build. Run: node --test test/api/
const test = require('node:test');
const assert = require('node:assert/strict');
const { api, inventory, cartWith } = require('./http');

test('the API is up and answers real data', async () => {
    assert.deepEqual((await api('GET', '/health')).body, { status: 'ok' });
    const tee = await inventory('GET', '/stock/TEE-1');
    assert.equal(tee.status, 200);
    assert.equal(tee.body.sku, 'TEE-1');
    assert.ok(Number.isInteger(tee.body.available));
    const created = await api('POST', '/api/carts');
    assert.equal(created.status, 201);
    assert.equal(typeof created.body.id, 'string');
    const read = await api('GET', `/api/carts/${created.body.id}`);
    assert.equal(read.status, 200);
    assert.deepEqual(read.body.items, []);
});

test('adding 5 mugs answers a line of 5400 with 10 % off', async () => {
    const id = (await api('POST', '/api/carts')).body.id;
    const r = await api('POST', `/api/carts/${id}/items`, { sku: 'MUG-1', qty: 5 });
    assert.equal(r.status, 201);
    assert.deepEqual(r.body.items[0], { sku: 'MUG-1', qty: 5, unitPrice: 1200, discountPercent: 10, lineTotal: 5400 });
    assert.equal(r.body.subtotal, 5400);
    assert.equal(r.body.total, 5400);
});

test('each cart line shows unitPrice, discountPercent and lineTotal; the subtotal is their sum', async () => {
    const id = await cartWith(['MUG-1', 5], ['TEE-1', 1]);
    const r = await api('GET', `/api/carts/${id}`);
    assert.equal(r.status, 200);
    assert.deepEqual(r.body.items, [
        { sku: 'MUG-1', qty: 5, unitPrice: 1200, discountPercent: 10, lineTotal: 5400 },
        { sku: 'TEE-1', qty: 1, unitPrice: 2500, discountPercent: 0, lineTotal: 2500 },
    ]);
    assert.equal(r.body.subtotal, r.body.items.reduce((s, l) => s + l.lineTotal, 0));
    assert.equal(r.body.subtotal, 7900);
    assert.equal(r.body.discount, 0);
    assert.equal(r.body.total, 7900);
});

test('a promo code applies to the quantity-discounted subtotal', async () => {
    const save10 = await cartWith(['MUG-1', 5]);
    const a = await api('POST', `/api/carts/${save10}/promo`, { code: 'SAVE10' });
    assert.equal(a.status, 200);
    assert.deepEqual([a.body.subtotal, a.body.discount, a.body.total], [5400, 540, 4860]);
    const fiveOff = await cartWith(['MUG-1', 5]);
    const b = await api('POST', `/api/carts/${fiveOff}/promo`, { code: 'FIVEOFF' });
    assert.equal(b.status, 200);
    assert.deepEqual([b.body.subtotal, b.body.discount, b.body.total], [5400, 500, 4900]);
});

test('PATCH sets a line quantity from 1 to 50 and leaves the other lines alone', async () => {
    const id = await cartWith(['MUG-1', 3], ['TEE-1', 1]);
    const one = await api('PATCH', `/api/carts/${id}/items/MUG-1`, { qty: 1 });
    assert.equal(one.status, 200);
    assert.equal(one.body.items.find((l) => l.sku === 'MUG-1').qty, 1);
    const fifty = await api('PATCH', `/api/carts/${id}/items/MUG-1`, { qty: 50 });
    assert.equal(fifty.status, 200);
    assert.equal(fifty.body.items.find((l) => l.sku === 'MUG-1').qty, 50);
    const read = await api('GET', `/api/carts/${id}`);
    assert.deepEqual(read.body.items.map((l) => [l.sku, l.qty]), [['MUG-1', 50], ['TEE-1', 1]]);
});

test('PATCH with a qty that is not an integer from 1 to 50 gets 400 and leaves the line as it was', async () => {
    const id = await cartWith(['MUG-1', 3]);
    for (const body of [{ qty: 0 }, { qty: 51 }, { qty: -1 }, { qty: 1.5 }, { qty: 'abc' }, {}, { qty: null }]) {
        const r = await api('PATCH', `/api/carts/${id}/items/MUG-1`, body);
        assert.equal(r.status, 400, `PATCH ${JSON.stringify(body)}`);
        assert.equal(typeof r.body.error, 'string');
    }
    const read = await api('GET', `/api/carts/${id}`);
    assert.deepEqual(read.body.items.map((l) => [l.sku, l.qty]), [['MUG-1', 3]]);
});

test('PATCH on a sku that is not in the cart gets 404 and adds no line', async () => {
    const id = await cartWith(['MUG-1', 1]);
    for (const sku of ['TEE-1', 'NOPE-1']) {
        const r = await api('PATCH', `/api/carts/${id}/items/${sku}`, { qty: 2 });
        assert.equal(r.status, 404, `PATCH ${sku}`);
        assert.deepEqual(r.body, { error: 'item not in cart' });
    }
    const read = await api('GET', `/api/carts/${id}`);
    assert.deepEqual(read.body.items.map((l) => [l.sku, l.qty]), [['MUG-1', 1]]);
});

test('the PATCH answer is the cart with its prices worked out again', async () => {
    const id = await cartWith(['MUG-1', 1]);
    const five = await api('PATCH', `/api/carts/${id}/items/MUG-1`, { qty: 5 });
    assert.equal(five.status, 200);
    assert.deepEqual(five.body.items[0], { sku: 'MUG-1', qty: 5, unitPrice: 1200, discountPercent: 10, lineTotal: 5400 });
    assert.deepEqual([five.body.subtotal, five.body.total], [5400, 5400]);
    const ten = await api('PATCH', `/api/carts/${id}/items/MUG-1`, { qty: 10 });
    assert.deepEqual([ten.body.items[0].discountPercent, ten.body.items[0].lineTotal], [20, 9600]);
    const four = await api('PATCH', `/api/carts/${id}/items/MUG-1`, { qty: 4 });
    assert.deepEqual([four.body.items[0].discountPercent, four.body.items[0].lineTotal], [0, 4800]);
});

test('PATCH on an unknown cart gets the same 404 as reading it', async () => {
    const patched = await api('PATCH', '/api/carts/999999/items/MUG-1', { qty: 2 });
    const read = await api('GET', '/api/carts/999999');
    assert.equal(patched.status, 404);
    assert.deepEqual(patched.body, { error: 'cart not found' });
    assert.deepEqual([patched.status, patched.body], [read.status, read.body]);
});
