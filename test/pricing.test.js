// Quantity pricing (docs/spec/shop-v2.md R1): line totals and the cart subtotal (node:test). Run: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const pricing = require('../src/pricing');
const cart = require('../src/cart');

test('a line total takes the quantity discount off every unit', () => {
    assert.equal(pricing.lineTotal(1200, 4), 4800);
    assert.equal(pricing.lineTotal(1200, 5), 5400);
    assert.equal(pricing.lineTotal(1800, 9), 14580);
    assert.equal(pricing.lineTotal(2500, 10), 20000);
    assert.equal(pricing.lineTotal(1200, 50), 48000);
});

test('the discount is 0 % under 5 units, 10 % for 5 to 9, 20 % from 10', () => {
    assert.deepEqual([4, 5, 9, 10].map(pricing.discountPercent), [0, 10, 10, 20]);
});

test('the cart subtotal is the sum of the discounted line totals', () => {
    const c = cart.create();
    cart.addItem(c, 'MUG-1', 5);
    cart.addItem(c, 'TEE-1', 1);
    assert.equal(cart.subtotal(c), 7900);
});
