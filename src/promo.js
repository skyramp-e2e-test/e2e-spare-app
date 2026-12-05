// Promo codes (test data). A cart takes one promo code; applying a second one, or the same one again, is refused.
const CODES = {
    SAVE10: { kind: 'percent', value: 10 },
    FIVEOFF: { kind: 'amount', value: 500 },
};

function apply(cart, code) {
    const c = String(code || '').trim().toUpperCase();
    if (!CODES[c]) return { error: 'unknown promo code', status: 404 };
    if (cart.promo) return { error: 'a promo code is already applied to this cart', status: 409 };
    cart.promo = c;
    return { cart };
}

function discount(cart, subtotal) {
    const p = cart.promo && CODES[cart.promo];
    if (!p) return 0;
    const d = p.kind === 'percent' ? Math.round((subtotal * p.value) / 100) : p.value;
    return Math.min(d, subtotal);
}

module.exports = { apply, discount };
