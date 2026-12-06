// Existing unit tests for promo codes (node:test). Run: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const cart = require('../src/cart');
const promo = require('../src/promo');

const cartWith = (sku, qty) => { const c = cart.create(); cart.addItem(c, sku, qty); return c; };

test('SAVE10 takes 10 % off the subtotal, rounded to the cent', () => {
    const c = cartWith('TEE-1', 1);
    assert.deepEqual(promo.apply(c, 'SAVE10'), { cart: c });
    assert.equal(promo.discount(c, 2500), 250);
    assert.equal(promo.discount(c, 1205), 121);
});

test('FIVEOFF takes 500 off, never more than the subtotal', () => {
    const c = cartWith('MUG-1', 1);
    promo.apply(c, 'FIVEOFF');
    assert.equal(promo.discount(c, 1200), 500);
    assert.equal(promo.discount(c, 300), 300);
});

test('codes are matched without regard to case or surrounding spaces', () => {
    const c = cartWith('MUG-1', 1);
    assert.ok(promo.apply(c, '  save10 ').cart);
    assert.equal(c.promo, 'SAVE10');
});

test('an unknown code is refused with 404 and leaves the cart as it was', () => {
    const c = cartWith('MUG-1', 1);
    assert.deepEqual(promo.apply(c, 'FREE'), { error: 'unknown promo code', status: 404 });
    assert.equal(c.promo, null);
});

test('a cart takes one code: a second one, or the same again, is refused with 409', () => {
    const c = cartWith('MUG-1', 1);
    promo.apply(c, 'SAVE10');
    assert.equal(promo.apply(c, 'FIVEOFF').status, 409);
    assert.equal(promo.apply(c, 'SAVE10').status, 409);
    assert.equal(c.promo, 'SAVE10');
});

test('no code means no discount', () => {
    assert.equal(promo.discount(cartWith('MUG-1', 1), 1200), 0);
});
