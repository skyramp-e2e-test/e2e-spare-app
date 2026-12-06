// Requests to the running shop (docker compose up; shipping quotes need --profile carrier).
const API_URL = process.env.API_URL || process.env.SKYRAMP_TEST_SERVICE_URL_API || 'http://localhost:3000';
const INVENTORY_URL = process.env.INVENTORY_URL || process.env.SKYRAMP_TEST_SERVICE_URL_INVENTORY || 'http://localhost:4000';
const SHIPPING_URL = process.env.SHIPPING_URL || process.env.SKYRAMP_TEST_SERVICE_URL_SHIPPING || 'http://localhost:4100';

/** Sends a request and answers {status, body}; `json` is sent as the JSON body. */
async function call(method, url, json) {
    const res = await fetch(url, {
        method,
        headers: json === undefined ? {} : { 'content-type': 'application/json' },
        body: json === undefined ? undefined : JSON.stringify(json),
        signal: AbortSignal.timeout(10000),
    });
    const text = await res.text();
    let body;
    try { body = JSON.parse(text); } catch { body = text; }
    return { status: res.status, body };
}

const api = (method, path, json) => call(method, API_URL + path, json);
const inventory = (method, path, json) => call(method, INVENTORY_URL + path, json);
const shippingService = (method, path, json) => call(method, SHIPPING_URL + path, json);

/** Creates a cart holding the given [sku, qty] lines and answers its id. */
async function cartWith(...lines) {
    const created = await api('POST', '/api/carts');
    if (created.status !== 201) throw new Error(`POST /api/carts answered ${created.status}`);
    for (const [sku, qty] of lines) {
        const r = await api('POST', `/api/carts/${created.body.id}/items`, { sku, qty });
        if (r.status !== 201) throw new Error(`adding ${qty} ${sku} answered ${r.status} ${JSON.stringify(r.body)}`);
    }
    return created.body.id;
}

/** Units of a sku the inventory service has available. */
async function available(sku) {
    const r = await inventory('GET', `/stock/${sku}`);
    if (r.status !== 200) throw new Error(`GET /stock/${sku} answered ${r.status}`);
    return r.body.available;
}

module.exports = { API_URL, INVENTORY_URL, SHIPPING_URL, api, inventory, shippingService, cartWith, available };
