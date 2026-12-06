// Cancelling an order (docs/spec/shop-v2.md R5) when the inventory service fails part-way through giving stock back.
// A stand-in inventory replaces fetch for this process (node:test). Run: npm test
const test = require('node:test');
const assert = require('node:assert/strict');

test('a cancel retried after a failed release gives each line back exactly once', async (t) => {
    const stock = { 'MUG-1': 25, 'TEE-1': 10 };
    const before = { ...stock };
    let failNextTeeRelease = false;
    const realFetch = globalThis.fetch;
    t.after(() => { globalThis.fetch = realFetch; });
    globalThis.fetch = async (url, opts) => {
        const [, sku, action] = new URL(url).pathname.match(/^\/stock\/([^/]+)\/(reserve|release)$/);
        const { qty } = JSON.parse(opts.body);
        if (action === 'release' && sku === 'TEE-1' && failNextTeeRelease) {
            failNextTeeRelease = false;
            return new Response(JSON.stringify({ error: 'inventory hiccup' }), { status: 500 });
        }
        stock[sku] += action === 'release' ? qty : -qty;
        return new Response(JSON.stringify({ sku, available: stock[sku] }), { status: 200 });
    };
    for (const m of ['../src/checkout', '../src/cart', '../src/promo', '../src/pricing']) delete require.cache[require.resolve(m)];
    const cart = require('../src/cart');
    const checkout = require('../src/checkout');

    const c = cart.create();
    cart.addItem(c, 'MUG-1', 2);
    cart.addItem(c, 'TEE-1', 1);
    const { order } = await checkout.checkout(c.id);
    assert.ok(order, 'checkout placed the order');

    failNextTeeRelease = true;
    const first = await checkout.cancel(order.id);
    assert.ok(first.error, 'the first cancel reports the failed release');
    let r = first;
    for (let attempt = 0; attempt < 3 && !r.order; attempt++) r = await checkout.cancel(order.id);
    assert.equal(r.order && r.order.status, 'cancelled');
    assert.deepEqual(stock, before);
});
