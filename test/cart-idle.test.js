// Abandoned carts (docs/spec/shop-v2.md R6): the hourly sweep deletes a cart nobody changed for 24 hours, and any
// change starts the 24 hours again. Mocked timers stand in for the clock (node:test). Run: npm test
const test = require('node:test');
const assert = require('node:assert/strict');

const HOUR = 60 * 60 * 1000;

/** A fresh src/cart.js (and src/promo.js) loaded under mocked setInterval and Date, starting at t = 0. */
function freshModules(t) {
    t.mock.timers.enable({ apis: ['setInterval', 'Date'], now: 0 });
    for (const m of ['../src/cart', '../src/pricing', '../src/promo']) delete require.cache[require.resolve(m)];
    return { cart: require('../src/cart'), promo: require('../src/promo') };
}

test('a cart untouched for 24 hours is deleted by the hourly sweep', (t) => {
    const { cart } = freshModules(t);
    const c = cart.create();
    t.mock.timers.tick(23 * HOUR);
    assert.equal(cart.get(c.id), c);
    t.mock.timers.tick(HOUR);
    assert.equal(cart.get(c.id), null);
});

test('adding an item starts the 24 hours again', (t) => {
    const { cart } = freshModules(t);
    const c = cart.create();
    t.mock.timers.tick(12 * HOUR);
    assert.ok(cart.addItem(c, 'MUG-1', 1).cart);
    t.mock.timers.tick(12 * HOUR);
    assert.equal(cart.get(c.id), c);
    t.mock.timers.tick(12 * HOUR);
    assert.equal(cart.get(c.id), null);
});

test('changing an item quantity starts the 24 hours again', (t) => {
    const { cart } = freshModules(t);
    const c = cart.create();
    cart.addItem(c, 'MUG-1', 1);
    t.mock.timers.tick(12 * HOUR);
    assert.ok(cart.setQty(c, 'MUG-1', 3).cart);
    t.mock.timers.tick(12 * HOUR);
    assert.equal(cart.get(c.id), c);
    t.mock.timers.tick(12 * HOUR);
    assert.equal(cart.get(c.id), null);
});

test('removing an item starts the 24 hours again', (t) => {
    const { cart } = freshModules(t);
    const c = cart.create();
    cart.addItem(c, 'MUG-1', 1);
    cart.addItem(c, 'TEE-1', 1);
    t.mock.timers.tick(12 * HOUR);
    assert.equal(cart.removeItem(c, 'MUG-1'), true);
    t.mock.timers.tick(12 * HOUR);
    assert.equal(cart.get(c.id), c);
    t.mock.timers.tick(12 * HOUR);
    assert.equal(cart.get(c.id), null);
});

test('applying a promo code starts the 24 hours again', (t) => {
    const { cart, promo } = freshModules(t);
    const c = cart.create();
    cart.addItem(c, 'MUG-1', 1);
    t.mock.timers.tick(12 * HOUR);
    assert.deepEqual(promo.apply(c, 'SAVE10'), { cart: c });
    t.mock.timers.tick(12 * HOUR);
    assert.equal(cart.get(c.id), c);
    t.mock.timers.tick(12 * HOUR);
    assert.equal(cart.get(c.id), null);
});
