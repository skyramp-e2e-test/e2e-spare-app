// Carts for the node:test tests in this folder.
const cart = require('../src/cart');

/** A new cart holding `qty` of `sku`. */
const cartWith = (sku, qty) => { const c = cart.create(); cart.addItem(c, sku, qty); return c; };

module.exports = { cartWith };
