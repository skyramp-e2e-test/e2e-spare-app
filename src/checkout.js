const cart = require('./cart');
const promo = require('./promo');

const INVENTORY_URL = process.env.INVENTORY_URL || 'http://localhost:4000';
const orders = [];

async function reserve(sku, qty) {
    const res = await fetch(`${INVENTORY_URL}/stock/${encodeURIComponent(sku)}/reserve`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ qty }),
    });
    return { ok: res.ok, status: res.status, body: await res.json().catch(() => ({})) };
}

async function checkout(cartId) {
    const c = cart.get(cartId);
    if (!c) return { error: 'cart not found', status: 404 };
    if (c.items.length === 0) return { error: 'cart is empty', status: 400 };
    for (const i of c.items) {
        const r = await reserve(i.sku, i.qty);
        if (!r.ok) return { error: `cannot reserve ${i.sku}: ${r.body.error || r.status}`, status: r.status === 409 ? 409 : 502 };
    }
    const subtotal = cart.subtotal(c);
    const discount = promo.discount(c, subtotal);
    const order = { id: String(orders.length + 1), cartId: c.id, items: c.items, promo: c.promo, subtotal, discount, total: subtotal - discount };
    orders.push(order);
    c.items = [];
    c.promo = null;
    return { order };
}

module.exports = { checkout, orders };
