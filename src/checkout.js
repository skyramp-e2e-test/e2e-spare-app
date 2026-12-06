const cart = require('./cart');
const promo = require('./promo');

const INVENTORY_URL = process.env.INVENTORY_URL || 'http://localhost:4000';
const orders = [];

async function stockCall(sku, action, qty) {
    const res = await fetch(`${INVENTORY_URL}/stock/${encodeURIComponent(sku)}/${action}`, {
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
        const r = await stockCall(i.sku, 'reserve', i.qty);
        if (!r.ok) return { error: `cannot reserve ${i.sku}: ${r.body.error || r.status}`, status: r.status === 409 ? 409 : 502 };
    }
    const subtotal = cart.subtotal(c);
    const discount = promo.discount(c, subtotal);
    const order = {
        id: String(orders.length + 1), cartId: c.id, status: 'placed', createdAt: new Date().toISOString(),
        items: cart.lines(c), promo: c.promo, subtotal, discount, total: subtotal - discount,
    };
    orders.push(order);
    c.items = [];
    c.promo = null;
    return { order };
}

/** R5: cancelling a placed order gives its stock back to the inventory service. */
async function cancel(orderId) {
    const o = orders.find((x) => x.id === String(orderId));
    if (!o) return { error: 'order not found', status: 404 };
    if (o.status === 'cancelled') return { error: 'order is already cancelled', status: 409 };
    for (const i of o.items) {
        const r = await stockCall(i.sku, 'release', i.qty);
        if (!r.ok) return { error: `cannot release ${i.sku}: ${r.body.error || r.status}`, status: 502 };
    }
    o.status = 'cancelled';
    o.cancelledAt = new Date().toISOString();
    return { order: o };
}

/** R4: newest first; `limit` 1 to 100, default 20. */
function list(limit) {
    return orders.slice().reverse().slice(0, limit);
}

module.exports = { checkout, cancel, list, orders };
