// Existing unit tests for carts (node:test). Run: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const cart = require('../src/cart');

test('a new cart is empty, with no promo code', () => {
    const c = cart.create();
    assert.deepEqual(c.items, []);
    assert.equal(c.promo, null);
    assert.equal(cart.get(c.id), c);
});

test('carts get their own ids', () => {
    assert.notEqual(cart.create().id, cart.create().id);
});

test('an unknown cart id gives null', () => {
    assert.equal(cart.get('no-such-cart'), null);
});

test('adding a known sku adds a line; adding it again raises its quantity', () => {
    const c = cart.create();
    cart.addItem(c, 'MUG-1', 1);
    cart.addItem(c, 'MUG-1', 2);
    assert.deepEqual(c.items, [{ sku: 'MUG-1', qty: 3 }]);
});

test('an unknown sku is refused with 404', () => {
    const c = cart.create();
    assert.deepEqual(cart.addItem(c, 'NOPE-1', 1), { error: 'unknown sku', status: 404 });
    assert.deepEqual(c.items, []);
});

test('a quantity that is not a positive integer is refused with 400', () => {
    const c = cart.create();
    for (const q of [0, -1, 1.5, NaN]) assert.equal(cart.addItem(c, 'MUG-1', q).status, 400);
    assert.deepEqual(c.items, []);
});

test('removing a line drops it; removing a sku not in the cart reports false', () => {
    const c = cart.create();
    cart.addItem(c, 'MUG-1', 1);
    cart.addItem(c, 'TEE-1', 1);
    assert.equal(cart.removeItem(c, 'MUG-1'), true);
    assert.equal(cart.removeItem(c, 'MUG-1'), false);
    assert.deepEqual(c.items, [{ sku: 'TEE-1', qty: 1 }]);
});

test('the subtotal is price times quantity, summed over the lines (cents)', () => {
    const c = cart.create();
    cart.addItem(c, 'MUG-1', 2); // 2 x 1200
    cart.addItem(c, 'TEE-1', 1); // 1 x 2500
    assert.equal(cart.subtotal(c), 4900);
    assert.equal(cart.subtotal(cart.create()), 0);
});
