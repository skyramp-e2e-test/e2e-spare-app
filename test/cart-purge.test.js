// Abandoned carts (docs/spec/shop-v2.md, R6): a cart nobody has changed for 24 hours is deleted by an hourly sweep,
// and any change to it starts the 24 hours again. Run: npm test
const test = require('node:test');
const assert = require('node:assert/strict');

// The sweep's interval is created when src/cart.js loads, so the clock is mocked before it is required.
test.mock.timers.enable({ apis: ['setInterval', 'Date'], now: Date.UTC(2026, 0, 1) });
const cart = require('../src/cart');
const promo = require('../src/promo');

const HOUR = 60 * 60 * 1000;
const tick = (hours) => test.mock.timers.tick(hours * HOUR);
const cartWith = (...skus) => { const c = cart.create(); for (const s of skus) cart.addItem(c, s, 1); return c; };

test('a cart unchanged for 24 hours is deleted by the hourly sweep', () => {
    const c = cart.create();
    tick(23);
    assert.equal(cart.get(c.id), c);
    tick(1);
    assert.equal(cart.get(c.id), null);
});

test('adding items starts the 24 hours again', () => {
    const c = cart.create();
    tick(23);
    cart.addItem(c, 'MUG-1', 1);
    tick(23);
    assert.equal(cart.get(c.id), c);
    tick(1);
    assert.equal(cart.get(c.id), null);
});

test('changing a line quantity starts the 24 hours again', () => {
    const c = cartWith('MUG-1');
    tick(23);
    cart.setQty(c, 'MUG-1', 3);
    tick(23);
    assert.equal(cart.get(c.id), c);
    tick(1);
    assert.equal(cart.get(c.id), null);
});

test('removing items starts the 24 hours again', () => {
    const c = cartWith('MUG-1', 'TEE-1');
    tick(23);
    assert.equal(cart.removeItem(c, 'TEE-1'), true);
    tick(23);
    assert.equal(cart.get(c.id), c);
    tick(1);
    assert.equal(cart.get(c.id), null);
});

test('applying a promo code starts the 24 hours again', () => {
    const c = cartWith('MUG-1');
    tick(23);
    assert.deepEqual(promo.apply(c, 'SAVE10'), { cart: c });
    tick(2);
    assert.equal(cart.get(c.id), c, 'cart purged 2 hours after its promo code was applied');
    tick(21);
    assert.equal(cart.get(c.id), c);
    tick(1);
    assert.equal(cart.get(c.id), null);
});

test('a refused removal of a sku not in the cart does not keep the cart alive', () => {
    const c = cartWith('MUG-1');
    tick(23);
    assert.equal(cart.removeItem(c, 'TEE-1'), false);
    tick(1);
    assert.equal(cart.get(c.id), null);
});
