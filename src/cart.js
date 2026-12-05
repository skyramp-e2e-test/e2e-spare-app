const catalog = require('./catalog');

const MAX_QTY = 10; // most of one item a cart holds

const carts = new Map();
let nextId = 1;

function create() {
    const cart = { id: String(nextId++), items: [], promo: null };
    carts.set(cart.id, cart);
    return cart;
}

const get = (id) => carts.get(String(id)) || null;

function addItem(cart, sku, qty) {
    if (!catalog[sku]) return { error: 'unknown sku', status: 404 };
    if (!Number.isInteger(qty) || qty < 1) return { error: 'qty must be a positive integer', status: 400 };
    const line = cart.items.find((i) => i.sku === sku);
    const total = (line ? line.qty : 0) + qty;
    if (total > MAX_QTY) return { error: `at most ${MAX_QTY} of one item per cart`, status: 400 };
    if (line) line.qty = total;
    else cart.items.push({ sku, qty });
    return { cart };
}

function setQty(cart, sku, qty) {
    const line = cart.items.find((i) => i.sku === sku);
    if (!line) return { error: 'item not in cart', status: 404 };
    if (!Number.isInteger(qty) || qty < 0) return { error: 'qty must be a whole number, 0 or more', status: 400 };
    if (qty > MAX_QTY) return { error: `at most ${MAX_QTY} of one item per cart`, status: 400 };
    if (qty === 0) cart.items = cart.items.filter((i) => i.sku !== sku);
    else line.qty = qty;
    return { cart };
}

function removeItem(cart, sku) {
    const before = cart.items.length;
    cart.items = cart.items.filter((i) => i.sku !== sku);
    return before !== cart.items.length;
}

const subtotal = (cart) => cart.items.reduce((sum, i) => sum + catalog[i.sku].price * i.qty, 0);

module.exports = { MAX_QTY, create, get, addItem, setQty, removeItem, subtotal };
