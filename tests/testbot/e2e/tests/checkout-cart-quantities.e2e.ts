// Checkout API fed carts whose quantities were set with PATCH /api/carts/:id/items/:sku (capped at 10 of one item).
// Started from a Skyramp integration draft (POST cart, add item, PATCH, checkout, GET cart, GET order).
//
// Stock is shared and kept in memory by the inventory service, which has no way to restock: every check of stock
// compares the change around this test's own checkout, never an absolute level. Together these tests reserve
// 25 MUG-1 and 10 TEE-1, the whole stock of a freshly started app; run them against a freshly started app.
import { test, SkyrampClient, getBaseUrl } from '@skyramp/skyramp';
import { expect } from '@playwright/test';

const URL_localhost = getBaseUrl('SKYRAMP_TEST_SERVICE_URL_API', 'http://localhost:3000');
const URL_inventory = getBaseUrl('SKYRAMP_TEST_SERVICE_URL_INVENTORY', 'http://localhost:4000');

const CAP_ERROR = 'at most 10 of one item per cart';
const QTY_ERROR = 'qty must be a whole number, 0 or more';

type Res = { status: number; body: any };

const client = new SkyrampClient();

async function send(method: string, path: string, body?: unknown, url: string = URL_localhost): Promise<Res> {
    const response = await client.sendRequest({
        url,
        path,
        method,
        // A string is sent as it is, so a test can send a body JSON.stringify would not make (e.g. {"qty": null}).
        body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
        headers: { 'Content-Type': 'application/json' },
    });
    let parsed: any = response.responseBody;
    try {
        parsed = JSON.parse(response.responseBody);
    } catch {
        /* not JSON: keep the text */
    }
    return { status: response.statusCode, body: parsed };
}

async function stock(sku: string): Promise<number> {
    const r = await send('GET', `/stock/${sku}`, undefined, URL_inventory);
    expect(r.status, `GET /stock/${sku}`).toBe(200);
    return r.body.available;
}

async function newCart(items: Array<[string, number]>): Promise<string> {
    const created = await send('POST', '/api/carts', {});
    expect(created.status, 'POST /api/carts').toBe(201);
    const id = created.body.id;
    for (const [sku, qty] of items) {
        const added = await send('POST', `/api/carts/${id}/items`, { sku, qty });
        expect(added.status, `add ${sku} x${qty}`).toBe(201);
    }
    return id;
}

async function lineQty(cartId: string, sku: string): Promise<number | undefined> {
    const r = await send('GET', `/api/carts/${cartId}`);
    expect(r.status).toBe(200);
    const line = r.body.items.find((i: any) => i.sku === sku);
    return line && line.qty;
}

// The id the next order will get: orders are numbered 1, 2, ... in the API's memory.
async function nextOrderId(): Promise<number> {
    let n = 1;
    while ((await send('GET', `/api/orders/${n}`)).status === 200) n++;
    return n;
}

test.describe('checkout of carts whose quantities were set with PATCH', () => {
    test.setTimeout(60000);

    test('orders the quantity set with PATCH, reserves exactly it and empties the cart', async () => {
        const cart = await send('POST', '/api/carts', {});
        expect(cart.status).toBe(201);
        const cartId = cart.body.id;
        const added = await send('POST', `/api/carts/${cartId}/items`, { sku: 'MUG-1', qty: 2 });
        expect(added.status).toBe(201);
        const patched = await send('PATCH', `/api/carts/${cartId}/items/MUG-1`, { qty: 4 });
        expect(patched.status).toBe(200);
        expect(patched.body.items).toEqual([{ sku: 'MUG-1', qty: 4 }]);

        const before = await stock('MUG-1');
        const checkout = await send('POST', '/api/checkout', { cartId });
        const after = await stock('MUG-1');

        expect(checkout.status).toBe(201);
        expect(checkout.body).toEqual({
            id: expect.any(String),
            cartId,
            items: [{ sku: 'MUG-1', qty: 4 }],
            promo: null,
            subtotal: 4800,
            discount: 0,
            total: 4800,
        });
        expect(before - after).toBe(4);

        const cartAfter = await send('GET', `/api/carts/${cartId}`);
        expect(cartAfter.status).toBe(200);
        expect(cartAfter.body.items).toEqual([]);
        expect(cartAfter.body.total).toBe(0);

        const order = await send('GET', `/api/orders/${checkout.body.id}`);
        expect(order.status).toBe(200);
        expect(order.body).toEqual(checkout.body);
    });

    test('refuses to check out a cart whose only line was set to 0', async () => {
        const cartId = await newCart([['MUG-1', 3]]);
        const patched = await send('PATCH', `/api/carts/${cartId}/items/MUG-1`, { qty: 0 });
        expect(patched.status).toBe(200);
        expect(patched.body.items).toEqual([]);

        const next = await nextOrderId();
        const before = await stock('MUG-1');
        const checkout = await send('POST', '/api/checkout', { cartId });
        const after = await stock('MUG-1');

        expect(checkout.status).toBe(400);
        expect(checkout.body).toEqual({ error: 'cart is empty' });
        expect(after).toBe(before);
        expect((await send('GET', `/api/orders/${next}`)).status).toBe(404);
    });

    test('checks out a cart holding 10 of one item, the most allowed', async () => {
        const cartId = await newCart([['MUG-1', 6]]);
        const patched = await send('PATCH', `/api/carts/${cartId}/items/MUG-1`, { qty: 10 });
        expect(patched.status).toBe(200);
        expect(patched.body.items).toEqual([{ sku: 'MUG-1', qty: 10 }]);

        const before = await stock('MUG-1');
        const checkout = await send('POST', '/api/checkout', { cartId });
        const after = await stock('MUG-1');

        expect(checkout.status).toBe(201);
        expect(checkout.body.items).toEqual([{ sku: 'MUG-1', qty: 10 }]);
        expect(checkout.body.subtotal).toBe(12000);
        expect(checkout.body.discount).toBe(0);
        expect(checkout.body.total).toBe(12000);
        expect(before - after).toBe(10);
    });

    test('computes the promo discount from the quantity set with PATCH', async () => {
        const cartId = await newCart([['MUG-1', 1]]);
        const promo = await send('POST', `/api/carts/${cartId}/promo`, { code: 'SAVE10' });
        expect(promo.status).toBe(200);
        const patched = await send('PATCH', `/api/carts/${cartId}/items/MUG-1`, { qty: 5 });
        expect(patched.status).toBe(200);

        const checkout = await send('POST', '/api/checkout', { cartId });

        expect(checkout.status).toBe(201);
        expect(checkout.body.items).toEqual([{ sku: 'MUG-1', qty: 5 }]);
        expect(checkout.body.promo).toBe('SAVE10');
        expect(checkout.body.subtotal).toBe(6000);
        expect(checkout.body.discount).toBe(600);
        expect(checkout.body.total).toBe(5400);
    });

    test('keeps a placed order as it was when its cart is edited afterwards', async () => {
        const cartId = await newCart([['MUG-1', 2]]);
        const checkout = await send('POST', '/api/checkout', { cartId });
        expect(checkout.status).toBe(201);
        const orderId = checkout.body.id;

        const patchGone = await send('PATCH', `/api/carts/${cartId}/items/MUG-1`, { qty: 7 });
        expect(patchGone.status).toBe(404);
        expect(patchGone.body).toEqual({ error: 'item not in cart' });

        expect((await send('POST', `/api/carts/${cartId}/items`, { sku: 'MUG-1', qty: 1 })).status).toBe(201);
        const patched = await send('PATCH', `/api/carts/${cartId}/items/MUG-1`, { qty: 9 });
        expect(patched.status).toBe(200);
        expect(patched.body.items).toEqual([{ sku: 'MUG-1', qty: 9 }]);

        const order = await send('GET', `/api/orders/${orderId}`);
        expect(order.status).toBe(200);
        expect(order.body.items).toEqual([{ sku: 'MUG-1', qty: 2 }]);
        expect(order.body.subtotal).toBe(2400);
        expect(order.body.total).toBe(2400);
    });

    test('PATCH replaces the quantity rather than adding to it, and checkout orders the new quantity', async () => {
        const cartId = await newCart([['MUG-1', 2]]);
        const patched = await send('PATCH', `/api/carts/${cartId}/items/MUG-1`, { qty: 3 });
        expect(patched.status).toBe(200);
        expect(patched.body.items).toEqual([{ sku: 'MUG-1', qty: 3 }]);
        expect(patched.body.subtotal).toBe(3600);

        const checkout = await send('POST', '/api/checkout', { cartId });
        expect(checkout.status).toBe(201);
        expect(checkout.body.items).toEqual([{ sku: 'MUG-1', qty: 3 }]);
    });

    test('PATCH to 0 removes only that line, and checkout orders the other lines', async () => {
        const cartId = await newCart([['MUG-1', 2], ['TEE-1', 1]]);
        const patched = await send('PATCH', `/api/carts/${cartId}/items/MUG-1`, { qty: 0 });
        expect(patched.status).toBe(200);
        expect(patched.body.items).toEqual([{ sku: 'TEE-1', qty: 1 }]);

        const before = await stock('MUG-1');
        const checkout = await send('POST', '/api/checkout', { cartId });
        const after = await stock('MUG-1');

        expect(checkout.status).toBe(201);
        expect(checkout.body.items).toEqual([{ sku: 'TEE-1', qty: 1 }]);
        expect(checkout.body.subtotal).toBe(2500);
        expect(after).toBe(before);
    });

    // TEE-1 instead of MUG-1 from here on: the tests above use all 25 MUG-1 a fresh app stocks.
    test('PATCH above 10 is refused and leaves the quantity as it was; 10 is accepted', async () => {
        const cartId = await newCart([['TEE-1', 2]]);
        const refused = await send('PATCH', `/api/carts/${cartId}/items/TEE-1`, { qty: 11 });
        expect(refused.status).toBe(400);
        expect(refused.body).toEqual({ error: CAP_ERROR });
        expect(await lineQty(cartId, 'TEE-1')).toBe(2);

        const checkout = await send('POST', '/api/checkout', { cartId });
        expect(checkout.status).toBe(201);
        expect(checkout.body.items).toEqual([{ sku: 'TEE-1', qty: 2 }]);

        const other = await newCart([['TEE-1', 2]]);
        const atLimit = await send('PATCH', `/api/carts/${other}/items/TEE-1`, { qty: 10 });
        expect(atLimit.status).toBe(200);
        expect(atLimit.body.items).toEqual([{ sku: 'TEE-1', qty: 10 }]);
    });

    test('adding past 10 of one item in total is refused and leaves the cart as it was', async () => {
        const cartId = await newCart([['TEE-1', 6]]);
        const refused = await send('POST', `/api/carts/${cartId}/items`, { sku: 'TEE-1', qty: 5 });
        expect(refused.status).toBe(400);
        expect(refused.body).toEqual({ error: CAP_ERROR });
        expect(await lineQty(cartId, 'TEE-1')).toBe(6);
        const checkout = await send('POST', '/api/checkout', { cartId });
        expect(checkout.status).toBe(201);
        expect(checkout.body.items).toEqual([{ sku: 'TEE-1', qty: 6 }]);

        const second = await newCart([['TEE-1', 6]]);
        const toLimit = await send('POST', `/api/carts/${second}/items`, { sku: 'TEE-1', qty: 4 });
        expect(toLimit.status).toBe(201);
        expect(toLimit.body.items).toEqual([{ sku: 'TEE-1', qty: 10 }]);

        const third = await newCart([]);
        const tooMany = await send('POST', `/api/carts/${third}/items`, { sku: 'TEE-1', qty: 11 });
        expect(tooMany.status).toBe(400);
        expect(tooMany.body).toEqual({ error: CAP_ERROR });
        const thirdCart = await send('GET', `/api/carts/${third}`);
        expect(thirdCart.body.items).toEqual([]);
    });

    test('PATCH with a quantity that is not a whole number 0 or more is refused and changes nothing', async () => {
        // One TEE-1 rather than two: the tests above leave one TEE-1 of a fresh app's stock.
        const cartId = await newCart([['TEE-1', 1]]);
        for (const bad of ['{"qty": -1}', '{"qty": 2.5}', '{"qty": "abc"}', '{}']) {
            const r = await send('PATCH', `/api/carts/${cartId}/items/TEE-1`, bad);
            expect.soft(r.status, `PATCH ${bad}`).toBe(400);
            expect.soft(r.body, `PATCH ${bad}`).toEqual({ error: QTY_ERROR });
            expect.soft(await lineQty(cartId, 'TEE-1'), `line after PATCH ${bad}`).toBe(1);
        }
        const checkout = await send('POST', '/api/checkout', { cartId });
        expect(checkout.status).toBe(201);
        expect(checkout.body.items).toEqual([{ sku: 'TEE-1', qty: 1 }]);
    });

    test('PATCH of an item not in the cart, or of a cart that does not exist, answers 404 like DELETE', async () => {
        const cartId = await newCart([['MUG-1', 1]]);
        const patchMissing = await send('PATCH', `/api/carts/${cartId}/items/TEE-1`, { qty: 2 });
        const deleteMissing = await send('DELETE', `/api/carts/${cartId}/items/TEE-1`);
        expect(patchMissing.status).toBe(404);
        expect(patchMissing.body).toEqual({ error: 'item not in cart' });
        expect(patchMissing.status).toBe(deleteMissing.status);
        expect(patchMissing.body).toEqual(deleteMissing.body);

        const noCart = await send('PATCH', '/api/carts/999999/items/MUG-1', { qty: 1 });
        expect(noCart.status).toBe(404);
        expect(noCart.body).toEqual({ error: 'cart not found' });

        const checkout = await send('POST', '/api/checkout', { cartId });
        expect(checkout.status).toBe(201);
        expect(checkout.body.items).toEqual([{ sku: 'MUG-1', qty: 1 }]);
    });

    test('PATCH with a null, empty, false or array qty is refused instead of removing the line', async () => {
        const carts: string[] = [];
        for (const bad of ['{"qty": null}', '{"qty": ""}', '{"qty": false}', '{"qty": []}']) {
            const cartId = await newCart([['MUG-1', 2]]);
            carts.push(cartId);
            const r = await send('PATCH', `/api/carts/${cartId}/items/MUG-1`, bad);
            expect.soft(r.status, `PATCH ${bad}`).toBe(400);
            expect.soft(await lineQty(cartId, 'MUG-1'), `line after PATCH ${bad}`).toBe(2);
        }
        const checkout = await send('POST', '/api/checkout', { cartId: carts[0] });
        expect(checkout.status).toBe(201);
        expect(checkout.body.items).toEqual([{ sku: 'MUG-1', qty: 2 }]);
    });
});
