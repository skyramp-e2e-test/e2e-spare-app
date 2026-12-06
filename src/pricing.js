// Quantity pricing (docs/spec/shop-v2.md, R1): a cart line of 5 to 9 units gets 10 % off, 10 or more units 20 % off.
const TIERS = [
    { min: 10, percent: 20 },
    { min: 5, percent: 10 },
];

const tierFor = (qty) => TIERS.find((t) => qty >= t.min) || null;

/** The line's total in cents: unit price times quantity, less its quantity discount, rounded to the cent. */
function lineTotal(unitPrice, qty) {
    const full = unitPrice * qty;
    const tier = tierFor(qty);
    if (!tier) return full;
    return full - Math.round((unitPrice * tier.percent) / 100);
}

const discountPercent = (qty) => (tierFor(qty) ? tierFor(qty).percent : 0);

module.exports = { lineTotal, discountPercent };
