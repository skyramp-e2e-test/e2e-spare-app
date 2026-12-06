// A cart line holds at most 50 units (docs/spec/shop-v2.md, R3). Run: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const cart = require('../src/cart');

test('adding items cannot take one line past 50 units, and the line is left as it was', () => {
    const full = cart.create();
    assert.deepEqual(cart.addItem(full, 'MUG-1', 50), { cart: full });
    assert.equal(full.items[0].qty, 50);
    assert.equal(cart.addItem(full, 'MUG-1', 1).status, 400);
    assert.deepEqual(full.items, [{ sku: 'MUG-1', qty: 50 }]);

    const tooMany = cart.create();
    assert.equal(cart.addItem(tooMany, 'MUG-1', 51).status, 400);
    assert.deepEqual(tooMany.items, []);

    const upTo = cart.create();
    cart.addItem(upTo, 'MUG-1', 49);
    assert.deepEqual(cart.addItem(upTo, 'MUG-1', 1), { cart: upTo });
    assert.deepEqual(upTo.items, [{ sku: 'MUG-1', qty: 50 }]);
});
