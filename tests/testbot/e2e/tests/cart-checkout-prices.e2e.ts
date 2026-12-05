// Carts, promo codes and checkout priced from the product list the API loads from the inventory service at start.
// Started from a Skyramp integration draft (Skyramp v1.3.56); carts and orders live in the API's memory and have no
// delete route, so the tracker's DELETE answers 404, which it counts as clean.
import { test, SkyrampClient, getResponseValue } from '@skyramp/skyramp';
import assert from 'assert';
import { API_URL, INVENTORY_URL, send, available } from '../support/shop-client';

// URL for test requests
const URL_localhost = API_URL;

/** Creates a cart and returns its id, tracked for cleanup the way the draft tracks it. */
async function newCart(client: SkyrampClient, tracker: any): Promise<string> {
    const r = await send(client, URL_localhost, 'POST', '/api/carts', {});
    assert.strictEqual(r.status, 201, 'status code');
    tracker.trackForCleanup({
        label: 'carts_carts',
        url: URL_localhost,
        path: '/api/carts/{carts}',
        method: 'DELETE',
        headers: undefined,
        pathParams: { carts: r.body.id },
    });
    return r.body.id;
}

const addItem = (client: SkyrampClient, id: string, body: unknown) =>
    send(client, URL_localhost, 'POST', '/api/carts/{carts}/items', body, { carts: id });
const getCart = (client: SkyrampClient, id: string) =>
    send(client, URL_localhost, 'GET', '/api/carts/{carts}', undefined, { carts: id });

test('checkout with SAVE10 totals the inventory prices, keeps line names and empties the cart', async () => {
    test.setTimeout(60000);

    // Invocation of Skyramp Client
    const client = new SkyrampClient();
    const mugStockBefore = await available(client, 'MUG-1');

    // Tracked resources are deleted in reverse order when this block exits
    await client.withResourceTracker(async (tracker) => {
        // Request Body
        const cartsPostRequestBody = `{}`;

        // Execute Request
        const cartsPostResponse = await client.sendRequest({
            url: URL_localhost,
            path: '/api/carts',
            method: 'POST',
            body: cartsPostRequestBody,
        });
        const carts_carts_carts = getResponseValue(cartsPostResponse, 'id');
        // Track this resource for cleanup at the end of the test.
        tracker.trackForCleanup({
            label: 'carts_carts',
            url: URL_localhost,
            path: '/api/carts/{carts}',
            method: 'DELETE',
            headers: undefined,
            pathParams: { carts: carts_carts_carts },
        });

        // Generated Assertions
        assert.strictEqual(cartsPostResponse.statusCode, 201, 'status code');
        assert.notStrictEqual(getResponseValue(cartsPostResponse, 'id'), null, 'value should not be null');

        // Request Body
        const itemsPostRequestBody = `{
            "qty": 2,
            "sku": "MUG-1"
        }`;

        // Execute Request
        const itemsPostResponse = await client.sendRequest({
            url: URL_localhost,
            path: '/api/carts/{carts}/items',
            method: 'POST',
            body: itemsPostRequestBody,
            pathParams: { carts: getResponseValue(cartsPostResponse, 'id') },
        });

        // Generated Assertions
        assert.strictEqual(itemsPostResponse.statusCode, 201, 'status code');
        assert.deepStrictEqual(JSON.parse(itemsPostResponse.responseBody).items, [{ sku: 'MUG-1', name: 'Mug', qty: 2 }]);

        // Execute Request
        const cartsCartsGetResponse = await client.sendRequest({
            url: URL_localhost,
            path: '/api/carts/{carts}',
            method: 'GET',
            pathParams: { carts: getResponseValue(cartsPostResponse, 'id') },
        });

        // Generated Assertions
        assert.strictEqual(cartsCartsGetResponse.statusCode, 200, 'status code');
        assert.strictEqual(JSON.parse(cartsCartsGetResponse.responseBody).subtotal, 2400);

        // Request Body
        const promoPostRequestBody = `{
            "code": "save10"
        }`;

        // Execute Request
        const promoPostResponse = await client.sendRequest({
            url: URL_localhost,
            path: '/api/carts/{carts}/promo',
            method: 'POST',
            body: promoPostRequestBody,
            pathParams: { carts: getResponseValue(cartsPostResponse, 'id') },
        });

        // Generated Assertions
        assert.strictEqual(promoPostResponse.statusCode, 200, 'status code');
        const promoCart = JSON.parse(promoPostResponse.responseBody);
        assert.strictEqual(promoCart.subtotal, 2400, 'subtotal');
        assert.strictEqual(promoCart.discount, 240, 'discount');
        assert.strictEqual(promoCart.total, 2160, 'total');

        // Request Body
        const checkoutPostRequestBody = JSON.stringify({ cartId: carts_carts_carts });

        // Execute Request
        const checkoutPostResponse = await client.sendRequest({
            url: URL_localhost,
            path: '/api/checkout',
            method: 'POST',
            body: checkoutPostRequestBody,
        });

        // Generated Assertions
        assert.strictEqual(checkoutPostResponse.statusCode, 201, 'status code');
        const order = JSON.parse(checkoutPostResponse.responseBody);
        assert.deepStrictEqual(order.items, [{ sku: 'MUG-1', name: 'Mug', qty: 2 }], 'order items');
        assert.strictEqual(order.subtotal, 2400, 'order subtotal');
        assert.strictEqual(order.discount, 240, 'order discount');
        assert.strictEqual(order.total, 2160, 'order total');
        assert.strictEqual(order.promo, 'SAVE10', 'order promo');
        assert.strictEqual(order.cartId, carts_carts_carts, 'order cartId');

        // Execute Request
        const ordersGetResponse = await client.sendRequest({
            url: URL_localhost,
            path: '/api/orders/{orders}',
            method: 'GET',
            pathParams: { orders: getResponseValue(checkoutPostResponse, 'id') },
        });

        // Generated Assertions
        assert.strictEqual(ordersGetResponse.statusCode, 200, 'status code');
        const readOrder = JSON.parse(ordersGetResponse.responseBody);
        assert.deepStrictEqual(readOrder.items, [{ sku: 'MUG-1', name: 'Mug', qty: 2 }], 'order read back items');
        assert.strictEqual(readOrder.total, 2160, 'order read back total');

        const after = await getCart(client, carts_carts_carts);
        assert.strictEqual(after.status, 200);
        assert.deepStrictEqual(after.body.items, [], 'cart emptied');
        assert.strictEqual(after.body.promo, null, 'promo cleared');
        assert.strictEqual(await available(client, 'MUG-1'), mugStockBefore - 2, 'MUG-1 stock down by 2');
    });
});

test('cart lines are priced and named from the inventory product list', async () => {
    const client = new SkyrampClient();
    const products = await send(client, INVENTORY_URL, 'GET', '/products');
    assert.strictEqual(products.status, 200);
    const list = products.body.products;
    await client.withResourceTracker(async (tracker) => {
        const id = await newCart(client, tracker);
        const r = await addItem(client, id, { sku: 'MUG-1', qty: 2 });
        assert.strictEqual(r.status, 201);
        assert.deepStrictEqual(r.body.items, [{ sku: 'MUG-1', name: list['MUG-1'].name, qty: 2 }]);
        assert.deepStrictEqual(r.body.items, [{ sku: 'MUG-1', name: 'Mug', qty: 2 }]);
        assert.strictEqual(r.body.subtotal, 2 * list['MUG-1'].price);
        assert.strictEqual(r.body.subtotal, 2400);
        assert.strictEqual(r.body.discount, 0);
        assert.strictEqual(r.body.total, 2400);

        const read = await getCart(client, id);
        assert.strictEqual(read.status, 200);
        assert.deepStrictEqual(read.body.items, [{ sku: 'MUG-1', name: 'Mug', qty: 2 }]);
        assert.strictEqual(read.body.subtotal, 2400);

        const tee = await addItem(client, id, { sku: 'TEE-1', qty: 1 });
        assert.strictEqual(tee.status, 201);
        assert.strictEqual(tee.body.subtotal, 4900);
        assert.strictEqual(tee.body.total, 4900);
        assert.deepStrictEqual(tee.body.items[1], { sku: 'TEE-1', name: 'T-shirt', qty: 1 });
        const read2 = await getCart(client, id);
        assert.strictEqual(read2.body.subtotal, 4900);

        const capCart = await newCart(client, tracker);
        const cap = await addItem(client, capCart, { sku: 'CAP-1', qty: 1 });
        assert.strictEqual(cap.status, 201);
        assert.deepStrictEqual(cap.body.items, [{ sku: 'CAP-1', name: 'Cap', qty: 1 }]);
        assert.strictEqual(cap.body.subtotal, 1800);
        assert.strictEqual(cap.body.total, 1800);
    });
});

test('a SKU not in the inventory product list is refused and the cart is left as it was', async () => {
    const client = new SkyrampClient();
    await client.withResourceTracker(async (tracker) => {
        const id = await newCart(client, tracker);
        assert.strictEqual((await addItem(client, id, { sku: 'MUG-1', qty: 1 })).status, 201);
        const bad = [
            { sku: 'NOPE-9', qty: 1 },
            { sku: 'mug-1', qty: 1 },
            { sku: ' MUG-1', qty: 1 },
            { sku: '', qty: 1 },
            { sku: 123, qty: 1 },
            { qty: 1 },
        ];
        for (const body of bad) {
            const r = await addItem(client, id, body);
            assert.strictEqual(r.status, 404, `status for ${JSON.stringify(body)}`);
            assert.deepStrictEqual(r.body, { error: 'unknown sku' }, `body for ${JSON.stringify(body)}`);
        }
        const read = await getCart(client, id);
        assert.deepStrictEqual(read.body.items, [{ sku: 'MUG-1', name: 'Mug', qty: 1 }]);
        assert.strictEqual(read.body.subtotal, 1200);
    });
});

test('adding a product to a cart without that cart answers cart not found', async () => {
    const client = new SkyrampClient();
    const r = await addItem(client, '99999', { sku: 'MUG-1', qty: 1 });
    assert.strictEqual(r.status, 404);
    assert.deepStrictEqual(r.body, { error: 'cart not found' });
});

test('adding the same product again adds to its line, which keeps its name', async () => {
    const client = new SkyrampClient();
    await client.withResourceTracker(async (tracker) => {
        const id = await newCart(client, tracker);
        assert.strictEqual((await addItem(client, id, { sku: 'TEE-1', qty: 1 })).status, 201);
        const r = await addItem(client, id, { sku: 'TEE-1', qty: '2' });
        assert.strictEqual(r.status, 201);
        assert.deepStrictEqual(r.body.items, [{ sku: 'TEE-1', name: 'T-shirt', qty: 3 }]);
        assert.strictEqual(r.body.subtotal, 7500);
        const read = await getCart(client, id);
        assert.deepStrictEqual(read.body.items, [{ sku: 'TEE-1', name: 'T-shirt', qty: 3 }]);
        assert.strictEqual(read.body.subtotal, 7500);
    });
});

test('a product added after checkout gets its name and the placed order keeps its own lines', async () => {
    const client = new SkyrampClient();
    await client.withResourceTracker(async (tracker) => {
        const id = await newCart(client, tracker);
        assert.strictEqual((await addItem(client, id, { sku: 'MUG-1', qty: 1 })).status, 201);
        const order = await send(client, URL_localhost, 'POST', '/api/checkout', { cartId: id });
        assert.strictEqual(order.status, 201);
        assert.deepStrictEqual(order.body.items, [{ sku: 'MUG-1', name: 'Mug', qty: 1 }]);
        const r = await addItem(client, id, { sku: 'TEE-1', qty: 1 });
        assert.strictEqual(r.status, 201);
        assert.deepStrictEqual(r.body.items, [{ sku: 'TEE-1', name: 'T-shirt', qty: 1 }]);
        assert.strictEqual(r.body.subtotal, 2500);
        const placed = await send(client, URL_localhost, 'GET', '/api/orders/{orders}', undefined, { orders: order.body.id });
        assert.strictEqual(placed.status, 200);
        assert.deepStrictEqual(placed.body.items, [{ sku: 'MUG-1', name: 'Mug', qty: 1 }]);
    });
});
