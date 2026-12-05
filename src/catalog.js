// Product names and prices, loaded from the inventory service when the API starts (GET /products).
const INVENTORY_URL = process.env.INVENTORY_URL || 'http://localhost:4000';
const catalog = {};

async function load() {
    const res = await fetch(`${INVENTORY_URL}/products`);
    if (!res.ok) throw new Error(`inventory answered ${res.status}`);
    Object.assign(catalog, (await res.json()).products);
    return Object.keys(catalog).length;
}

module.exports = { catalog, load };
