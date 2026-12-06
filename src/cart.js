const catalog = require('./catalog');
const pricing = require('./pricing');

const MAX_PER_ITEM = 50;
const IDLE_MS = 24 * 60 * 60 * 1000; // a cart untouched this long is purged (R6)
const SWEEP_MS = 60 * 60 * 1000; // purge sweep: hourly

const carts = new Map();
let nextId = 1;

const touch = (cart) => { cart.updatedAt = Date.now(); };

function create() {
    const cart = { id: String(nextId++), items: [], promo: null };
    touch(cart);
    carts.set(cart.id, cart);
    return cart;
}

const get = (id) => carts.get(String(id)) || null;

const badQty = (qty) => !Number.isInteger(qty) || qty < 1;

function addItem(cart, sku, qty) {
    if (!catalog[sku]) return { error: 'unknown sku', status: 404 };
    if (badQty(qty)) return { error: 'qty must be a positive integer', status: 400 };
    const line = cart.items.find((i) => i.sku === sku);
    if ((line ? line.qty : 0) + qty > MAX_PER_ITEM) return { error: `at most ${MAX_PER_ITEM} of one item per cart`, status: 400 };
    if (line) line.qty += qty;
    else cart.items.push({ sku, qty });
    touch(cart);
    return { cart };
}

/** Sets a line's quantity (R3): 1 to 50; the sku must already be in the cart. */
function setQty(cart, sku, qty) {
    const line = cart.items.find((i) => i.sku === sku);
    if (!line) return { error: 'item not in cart', status: 404 };
    if (badQty(qty)) return { error: 'qty must be a positive integer', status: 400 };
    if (qty > MAX_PER_ITEM) return { error: `at most ${MAX_PER_ITEM} of one item per cart`, status: 400 };
    line.qty = qty;
    touch(cart);
    return { cart };
}

function removeItem(cart, sku) {
    const before = cart.items.length;
    cart.items = cart.items.filter((i) => i.sku !== sku);
    touch(cart);
    return before !== cart.items.length;
}

const lines = (cart) => cart.items.map((i) => ({
    ...i,
    unitPrice: catalog[i.sku].price,
    discountPercent: pricing.discountPercent(i.qty),
    lineTotal: pricing.lineTotal(catalog[i.sku].price, i.qty),
}));

const subtotal = (cart) => lines(cart).reduce((sum, l) => sum + l.lineTotal, 0);
const grams = (cart) => cart.items.reduce((sum, i) => sum + catalog[i.sku].grams * i.qty, 0);

// R6: abandoned carts are purged by an hourly sweep once they have been untouched for 24 hours.
function purgeIdle(now) {
    for (const [id, c] of carts) if (now - c.updatedAt >= IDLE_MS) carts.delete(id);
}
setInterval(() => purgeIdle(Date.now()), SWEEP_MS).unref();

module.exports = { create, get, addItem, setQty, removeItem, lines, subtotal, grams, MAX_PER_ITEM };
