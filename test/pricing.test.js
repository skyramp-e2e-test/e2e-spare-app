// Quantity pricing (docs/spec/shop-v2.md, R1). Run: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const pricing = require('../src/pricing');

test('a line of fewer than 5 units gets no quantity discount', () => {
    assert.equal(pricing.discountPercent(4), 0);
    assert.equal(pricing.lineTotal(1200, 4), 4800);
});

test('a line of 5 to 9 units gets 10 % off every unit', () => {
    assert.equal(pricing.discountPercent(5), 10);
    assert.equal(pricing.discountPercent(9), 10);
    assert.equal(pricing.lineTotal(1200, 5), 5400);
    assert.equal(pricing.lineTotal(1800, 9), 14580);
});

test('a line of 10 or more units gets 20 % off every unit', () => {
    assert.equal(pricing.discountPercent(10), 20);
    assert.equal(pricing.lineTotal(2500, 10), 20000);
    assert.equal(pricing.lineTotal(1200, 50), 48000);
});

test('a discounted line total is rounded to the cent', () => {
    assert.equal(pricing.lineTotal(1201, 7), 7566);
    assert.equal(pricing.lineTotal(1001, 12), 9610);
});
