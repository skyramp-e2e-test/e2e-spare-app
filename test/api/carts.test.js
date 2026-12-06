// Cart routes against the running API (docs/spec/shop-v2.md R1, R3, and the cart routes as before).
// Run: node --test test/api/ (needs the shop running, e.g. `docker compose up --build`).
const test = require('node:test');
const assert = require('node:assert/strict');
const { api, newCart } = require('./http');

const lineOf = (cartView, sku) => cartView.items.find((i) => i.sku === sku);

async function addAndRead(sku, qty) {
    const { body: created } = await api('POST', '/api/carts');
    const added = await api('POST', `/api/carts/${created.id}/items`, { sku, qty });
    const read = await api('GET', `/api/carts/${created.id}`);
    return { id: created.id, added, read };
}

test('a line of fewer than 5 units gets no quantity discount', async () => {
    const { added, read } = await addAndRead('MUG-1', 4);
    assert.equal(added.status, 201);
    for (const view of [added.body, read.body]) {
        assert.deepEqual(lineOf(view, 'MUG-1'), { sku: 'MUG-1', qty: 4, unitPrice: 1200, discountPercent: 0, lineTotal: 4800 });
        assert.equal(view.subtotal, 4800);
    }
});

test('a line of 5 units gets 10 % off every unit', async () => {
    const { added, read } = await addAndRead('MUG-1', 5);
    assert.equal(added.status, 201);
    for (const view of [added.body, read.body]) {
        const line = lineOf(view, 'MUG-1');
        assert.equal(line.discountPercent, 10);
        assert.equal(line.lineTotal, 5400);
        assert.equal(view.subtotal, 5400);
        assert.equal(view.total, 5400);
    }
});

test('a line of 9 units gets 10 % off every unit', async () => {
    const { added, read } = await addAndRead('CAP-1', 9);
    assert.equal(added.status, 201);
    for (const view of [added.body, read.body]) {
        const line = lineOf(view, 'CAP-1');
        assert.equal(line.discountPercent, 10);
        assert.equal(line.lineTotal, 14580);
        assert.equal(view.subtotal, 14580);
    }
});

test('a line of 10 or more units gets 20 % off every unit', async () => {
    const tees = await addAndRead('TEE-1', 10);
    assert.equal(tees.added.status, 201);
    assert.equal(lineOf(tees.added.body, 'TEE-1').discountPercent, 20);
    assert.equal(lineOf(tees.added.body, 'TEE-1').lineTotal, 20000);
    assert.equal(lineOf(tees.read.body, 'TEE-1').lineTotal, 20000);
    const mugs = await addAndRead('MUG-1', 50);
    assert.equal(mugs.added.status, 201);
    assert.equal(lineOf(mugs.added.body, 'MUG-1').discountPercent, 20);
    assert.equal(lineOf(mugs.added.body, 'MUG-1').lineTotal, 48000);
    assert.equal(lineOf(mugs.read.body, 'MUG-1').lineTotal, 48000);
});

test('5, 9 and 10 units: each 201 answer prices the line by its tier', async () => {
    const expected = [['MUG-1', 5, 10, 5400], ['CAP-1', 9, 10, 14580], ['TEE-1', 10, 20, 20000]];
    for (const [sku, qty, percent, total] of expected) {
        const { body } = await api('POST', '/api/carts');
        const r = await api('POST', `/api/carts/${body.id}/items`, { sku, qty });
        assert.equal(r.status, 201);
        assert.equal(lineOf(r.body, sku).discountPercent, percent, `${qty} ${sku} discountPercent`);
        assert.equal(lineOf(r.body, sku).lineTotal, total, `${qty} ${sku} lineTotal`);
        assert.equal(r.body.subtotal, total, `${qty} ${sku} subtotal`);
    }
});

test('each cart line shows unitPrice, discountPercent and lineTotal; the subtotal is their sum', async () => {
    const id = await newCart(['MUG-1', 5], ['TEE-1', 1]);
    const { status, body } = await api('GET', `/api/carts/${id}`);
    assert.equal(status, 200);
    for (const line of body.items) {
        for (const field of ['unitPrice', 'discountPercent', 'lineTotal']) assert.equal(typeof line[field], 'number', `${line.sku}.${field}`);
    }
    assert.equal(body.subtotal, body.items.reduce((s, l) => s + l.lineTotal, 0));
    assert.deepEqual(body.items, [
        { sku: 'MUG-1', qty: 5, unitPrice: 1200, discountPercent: 10, lineTotal: 5400 },
        { sku: 'TEE-1', qty: 1, unitPrice: 2500, discountPercent: 0, lineTotal: 2500 },
    ]);
    assert.equal(body.subtotal, 7900);
});

test('a promo code applies to the quantity-discounted subtotal', async () => {
    const save = await api('POST', `/api/carts/${await newCart(['MUG-1', 5])}/promo`, { code: 'SAVE10' });
    assert.equal(save.status, 200);
    assert.deepEqual([save.body.subtotal, save.body.discount, save.body.total], [5400, 540, 4860]);
    const five = await api('POST', `/api/carts/${await newCart(['MUG-1', 5])}/promo`, { code: 'FIVEOFF' });
    assert.equal(five.status, 200);
    assert.deepEqual([five.body.subtotal, five.body.discount, five.body.total], [5400, 500, 4900]);
});

test('PATCH with a valid qty sets the line quantity and answers the cart', async () => {
    const id = await newCart(['MUG-1', 2]);
    const r = await api('PATCH', `/api/carts/${id}/items/MUG-1`, { qty: 7 });
    assert.equal(r.status, 200);
    assert.deepEqual(Object.keys(r.body).sort(), ['discount', 'id', 'items', 'promo', 'subtotal', 'total']);
    assert.equal(r.body.id, id);
    assert.equal(r.body.items.length, 1);
    assert.equal(lineOf(r.body, 'MUG-1').qty, 7);
    const read = await api('GET', `/api/carts/${id}`);
    assert.equal(lineOf(read.body, 'MUG-1').qty, 7);
});

test('the PATCH answer has prices worked out again, up and down a tier', async () => {
    const id = await newCart(['MUG-1', 4]);
    let r = await api('PATCH', `/api/carts/${id}/items/MUG-1`, { qty: 5 });
    assert.equal(r.status, 200);
    assert.equal(lineOf(r.body, 'MUG-1').discountPercent, 10);
    assert.equal(lineOf(r.body, 'MUG-1').lineTotal, 5400);
    assert.equal(r.body.subtotal, 5400);
    r = await api('PATCH', `/api/carts/${id}/items/MUG-1`, { qty: 4 });
    assert.equal(r.status, 200);
    assert.equal(lineOf(r.body, 'MUG-1').discountPercent, 0);
    assert.equal(lineOf(r.body, 'MUG-1').lineTotal, 4800);
    assert.equal(r.body.subtotal, 4800);
    r = await api('PATCH', `/api/carts/${id}/items/MUG-1`, { qty: 10 });
    assert.equal(r.status, 200);
    assert.equal(lineOf(r.body, 'MUG-1').discountPercent, 20);
    assert.equal(lineOf(r.body, 'MUG-1').lineTotal, 9600);
});

test('PATCH to 5 then back to 4 reprices the line', async () => {
    const id = await newCart(['MUG-1', 4]);
    const up = await api('PATCH', `/api/carts/${id}/items/MUG-1`, { qty: 5 });
    assert.equal(lineOf(up.body, 'MUG-1').discountPercent, 10);
    assert.equal(lineOf(up.body, 'MUG-1').lineTotal, 5400);
    assert.equal(up.body.subtotal, 5400);
    const down = await api('PATCH', `/api/carts/${id}/items/MUG-1`, { qty: 4 });
    assert.equal(lineOf(down.body, 'MUG-1').discountPercent, 0);
    assert.equal(lineOf(down.body, 'MUG-1').lineTotal, 4800);
});

test('PATCH qty must be an integer from 1 to 50; otherwise 400 and the line keeps its quantity', async () => {
    const id = await newCart(['MUG-1', 3]);
    for (const body of [{ qty: 0 }, { qty: 51 }, { qty: -1 }, { qty: 1.5 }, { qty: 'abc' }, { qty: null }, {}]) {
        const r = await api('PATCH', `/api/carts/${id}/items/MUG-1`, body);
        assert.equal(r.status, 400, JSON.stringify(body));
        assert.match(r.body.error, /qty|of one item/, JSON.stringify(body));
        const read = await api('GET', `/api/carts/${id}`);
        assert.equal(lineOf(read.body, 'MUG-1').qty, 3, JSON.stringify(body));
    }
    const one = await api('PATCH', `/api/carts/${id}/items/MUG-1`, { qty: 1 });
    assert.equal(one.status, 200);
    assert.equal(lineOf(one.body, 'MUG-1').qty, 1);
    const fifty = await api('PATCH', `/api/carts/${id}/items/MUG-1`, { qty: 50 });
    assert.equal(fifty.status, 200);
    assert.equal(lineOf(fifty.body, 'MUG-1').qty, 50);
});

test('PATCH of a sku not in the cart gets 404 like DELETE does, and adds no line', async () => {
    const id = await newCart(['MUG-1', 1]);
    const del = await api('DELETE', `/api/carts/${id}/items/TEE-1`);
    assert.deepEqual(del, { status: 404, body: { error: 'item not in cart' } });
    for (const sku of ['TEE-1', 'NOPE-1']) {
        const r = await api('PATCH', `/api/carts/${id}/items/${sku}`, { qty: 2 });
        assert.deepEqual(r, del, sku);
    }
    const read = await api('GET', `/api/carts/${id}`);
    assert.deepEqual(read.body.items.map((i) => [i.sku, i.qty]), [['MUG-1', 1]]);
});

test('PATCH on an unknown cart gets 404 like GET does', async () => {
    const get = await api('GET', '/api/carts/999999');
    assert.deepEqual(get, { status: 404, body: { error: 'cart not found' } });
    assert.deepEqual(await api('PATCH', '/api/carts/999999/items/MUG-1', { qty: 2 }), get);
});

test('adding items cannot take one line past 50 units', async () => {
    const id = await newCart();
    const qtyNow = async () => lineOf((await api('GET', `/api/carts/${id}`)).body, 'MUG-1').qty;
    assert.equal((await api('POST', `/api/carts/${id}/items`, { sku: 'MUG-1', qty: 48 })).status, 201);
    assert.equal((await api('POST', `/api/carts/${id}/items`, { sku: 'MUG-1', qty: 3 })).status, 400);
    assert.equal(await qtyNow(), 48);
    const two = await api('POST', `/api/carts/${id}/items`, { sku: 'MUG-1', qty: 2 });
    assert.equal(two.status, 201);
    assert.equal(lineOf(two.body, 'MUG-1').qty, 50);
    assert.equal((await api('POST', `/api/carts/${id}/items`, { sku: 'MUG-1', qty: 1 })).status, 400);
    assert.equal(await qtyNow(), 50);
    const other = await newCart();
    assert.equal((await api('POST', `/api/carts/${other}/items`, { sku: 'MUG-1', qty: 51 })).status, 400);
    assert.deepEqual((await api('GET', `/api/carts/${other}`)).body.items, []);
});
