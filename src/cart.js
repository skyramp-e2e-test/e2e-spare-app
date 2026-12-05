const { catalog } = require('./catalog');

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
    if (line) line.qty += qty;
    else cart.items.push({ sku, name: catalog[sku].name, qty });
    return { cart };
}

function removeItem(cart, sku) {
    const before = cart.items.length;
    cart.items = cart.items.filter((i) => i.sku !== sku);
    return before !== cart.items.length;
}

const subtotal = (cart) => cart.items.reduce((sum, i) => sum + catalog[i.sku].price * i.qty, 0);

module.exports = { create, get, addItem, removeItem, subtotal };
