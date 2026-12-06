// Shared helpers for the API tests in test/api/ (node:test, Node's own fetch). They need the shop running:
// api (default http://localhost:3000) and inventory (default http://localhost:4000), e.g. `docker compose up --build`.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const API = process.env.SKYRAMP_TEST_SERVICE_URL_API || 'http://localhost:3000';
const INVENTORY = process.env.SKYRAMP_TEST_SERVICE_URL_INVENTORY || 'http://localhost:4000';

// Orders placed by these tests, so .skyramp-style cleanups can cancel any a stopped run left placed.
const PLACED_ORDERS_FILE = path.join(os.tmpdir(), 'shop-api-test-orders.txt');

async function call(base, method, url, body) {
    const opts = { method, headers: {} };
    if (body !== undefined) {
        opts.headers['content-type'] = 'application/json';
        opts.body = JSON.stringify(body);
    }
    const res = await fetch(base + url, { ...opts, signal: AbortSignal.timeout(10000) });
    const text = await res.text();
    let json;
    try { json = JSON.parse(text); } catch { json = text; }
    return { status: res.status, body: json };
}

const api = (method, url, body) => call(API, method, url, body);
const inventory = (method, url, body) => call(INVENTORY, method, url, body);

/** A new cart holding the given [sku, qty] lines; returns its id. */
async function newCart(...lines) {
    const { body } = await api('POST', '/api/carts');
    for (const [sku, qty] of lines) {
        const r = await api('POST', `/api/carts/${body.id}/items`, { sku, qty });
        if (r.status !== 201) throw new Error(`adding ${qty} ${sku} answered ${r.status} ${JSON.stringify(r.body)}`);
    }
    return body.id;
}

/** Checks out a cart and records the order id; returns the response. */
async function placeOrder(cartId) {
    const r = await api('POST', '/api/checkout', { cartId });
    if (r.status === 201) fs.appendFileSync(PLACED_ORDERS_FILE, r.body.id + '\n');
    return r;
}

const available = async (sku) => (await inventory('GET', `/stock/${sku}`)).body.available;

module.exports = { API, INVENTORY, PLACED_ORDERS_FILE, api, inventory, newCart, placeOrder, available };
