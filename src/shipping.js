// R2: shipping quotes come from the carrier's quote service (shipping/, port 4100), at SHIPPING_URL.
const cart = require('./cart');

const SHIPPING_URL = process.env.SHIPPING_URL || 'http://localhost:4100';

async function quote(cartId, zip) {
    const c = cart.get(cartId);
    if (!c) return { error: 'cart not found', status: 404 };
    if (c.items.length === 0) return { error: 'cart is empty', status: 400 };
    if (!/^\d{5}$/.test(String(zip || ''))) return { error: 'zip must be 5 digits', status: 400 };
    let res;
    try {
        res = await fetch(`${SHIPPING_URL}/quote?zip=${zip}&grams=${cart.grams(c)}`);
    } catch {
        return { error: 'shipping quotes are unavailable', status: 503 };
    }
    const body = await res.json().catch(() => ({}));
    if (!res.ok) return { error: body.error || 'shipping quotes are unavailable', status: 503 };
    return { quote: { cartId: c.id, zip: body.zip, grams: body.grams, carrier: body.carrier, cents: body.cents } };
}

module.exports = { quote };
