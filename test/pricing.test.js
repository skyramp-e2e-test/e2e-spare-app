// Quantity pricing (docs/spec/shop-v2.md, R1), checked through carts in-process. Run: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const cart = require('../src/cart');
const pricing = require('../src/pricing');

const { cartWith } = require('./cart-fixtures');

test('lineTotal takes the quantity discount off every unit (spec examples)', () => {
    assert.equal(pricing.lineTotal(1200, 5), 5400);
    assert.equal(pricing.lineTotal(1800, 9), 14580);
    assert.equal(pricing.lineTotal(2500, 10), 20000);
    assert.equal(pricing.lineTotal(1200, 4), 4800);
});

test('a line of fewer than 5 units gets no quantity discount', () => {
    const c = cartWith('MUG-1', 4);
    assert.deepEqual(cart.lines(c)[0], { sku: 'MUG-1', qty: 4, unitPrice: 1200, discountPercent: 0, lineTotal: 4800 });
    assert.equal(pricing.lineTotal(1200, 1), 1200);
    assert.equal(pricing.discountPercent(4), 0);
});

test('a line of 5 to 9 units gets 10 % off every unit', () => {
    const five = cartWith('MUG-1', 5);
    assert.deepEqual(cart.lines(five)[0], { sku: 'MUG-1', qty: 5, unitPrice: 1200, discountPercent: 10, lineTotal: 5400 });
    assert.equal(cart.subtotal(five), 5400);
    const nine = cartWith('CAP-1', 9);
    assert.deepEqual(cart.lines(nine)[0], { sku: 'CAP-1', qty: 9, unitPrice: 1800, discountPercent: 10, lineTotal: 14580 });
});

test('a line of 10 or more units gets 20 % off every unit', () => {
    const ten = cartWith('TEE-1', 10);
    assert.deepEqual(cart.lines(ten)[0], { sku: 'TEE-1', qty: 10, unitPrice: 2500, discountPercent: 20, lineTotal: 20000 });
    const fifty = cartWith('MUG-1', 50);
    assert.deepEqual(cart.lines(fifty)[0], { sku: 'MUG-1', qty: 50, unitPrice: 1200, discountPercent: 20, lineTotal: 48000 });
});
