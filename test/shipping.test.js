// Shipping quotes when the carrier's quote service cannot be reached (docs/spec/shop-v2.md, R2). Run: npm test
const test = require('node:test');
const assert = require('node:assert/strict');

process.env.SHIPPING_URL = 'http://127.0.0.1:9'; // nothing listens here; read by src/shipping.js when it loads
const cart = require('../src/cart');
const shipping = require('../src/shipping');

test('an unreachable quote service gives 503 "shipping quotes are unavailable" and leaves the cart as it was', async () => {
    const c = cart.create();
    cart.addItem(c, 'MUG-1', 1);
    assert.deepEqual(await shipping.quote(c.id, '12345'), { error: 'shipping quotes are unavailable', status: 503 });
    assert.deepEqual(c.items, [{ sku: 'MUG-1', qty: 1 }]);
    assert.equal(cart.get(c.id), c);
});
