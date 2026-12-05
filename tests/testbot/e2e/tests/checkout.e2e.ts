// Checkout API (POST /api/checkout, GET /api/orders/:id) with carts whose quantities were set through
// PATCH /api/carts/:id/items/:sku. Started from a Skyramp integration draft; covers Pasted text AC1.
import { test } from '@skyramp/skyramp';
import assert from 'assert';
import { addItem, cartWith, getCart, patchItem, send, stock } from '../shop-api';

const checkout = (body: unknown) => send('POST', '/api/checkout', {}, body);
const getOrder = (orderId: string) => send('GET', '/api/orders/{order_id}', { order_id: orderId });

// Highest order id the API has answered for so far (orders are numbered 1, 2, 3, ...).
async function lastOrderId(): Promise<number> {
    let n = 0;
    while ((await getOrder(String(n + 1))).status === 200) n += 1;
    return n;
}

// Orders placed after `since` for the given cart (other tests may place orders meanwhile).
async function ordersForCartSince(since: number, cartId: string): Promise<unknown[]> {
    const found: unknown[] = [];
    for (let n = since + 1; ; n += 1) {
        const r = await getOrder(String(n));
        if (r.status !== 200) return found;
        if (r.body.cartId === cartId) found.push(r.body);
    }
}

test.describe.serial('checkout of a cart whose quantity was set with PATCH', () => {
    let cartId = '';
    let orderId = '';

    test('orders the patched quantity, reserves exactly that many, totals follow the promo', async () => {
        test.setTimeout(60000);
        const before = await stock('MUG-1');
        assert.ok(before >= 3, `MUG-1 stock is ${before}, need 3 for this test`);

        cartId = await cartWith([{ sku: 'MUG-1', qty: 1 }]);
        const patched = await patchItem(cartId, 'MUG-1', { qty: 3 });
        assert.strictEqual(patched.status, 200, 'PATCH status code');
        const promo = await send('POST', '/api/carts/{cart_id}/promo', { cart_id: cartId }, { code: 'SAVE10' });
        assert.strictEqual(promo.status, 200, 'promo status code');

        const placed = await checkout({ cartId });
        assert.strictEqual(placed.status, 201, `checkout status code: ${JSON.stringify(placed.body)}`);
        orderId = placed.body.id;
        assert.strictEqual(placed.body.cartId, cartId);
        assert.deepStrictEqual(placed.body.items, [{ sku: 'MUG-1', qty: 3 }]);
        assert.strictEqual(placed.body.promo, 'SAVE10');
        assert.strictEqual(placed.body.subtotal, 3600);
        assert.strictEqual(placed.body.discount, 360);
        assert.strictEqual(placed.body.total, 3240);

        const read = await getOrder(orderId);
        assert.strictEqual(read.status, 200, 'GET order status code');
        assert.deepStrictEqual(read.body, placed.body);

        assert.strictEqual(await stock('MUG-1'), before - 3, 'MUG-1 available drops by exactly 3');
    });

    test('empties the cart; later edits of it answer 404 for the ordered item and leave the order as placed', async () => {
        test.setTimeout(60000);
        assert.ok(orderId, 'the checkout above placed an order');

        const cart = await getCart(cartId);
        assert.strictEqual(cart.status, 200);
        assert.deepStrictEqual(cart.body.items, []);
        assert.strictEqual(cart.body.promo, null);

        const patched = await patchItem(cartId, 'MUG-1', { qty: 5 });
        assert.strictEqual(patched.status, 404);
        assert.deepStrictEqual(patched.body, { error: 'item not in cart' });

        assert.strictEqual((await addItem(cartId, 'MUG-1', 1)).status, 201);
        assert.strictEqual((await patchItem(cartId, 'MUG-1', { qty: 7 })).status, 200);

        const order = await getOrder(orderId);
        assert.strictEqual(order.status, 200);
        assert.deepStrictEqual(order.body.items, [{ sku: 'MUG-1', qty: 3 }]);
        assert.strictEqual(order.body.subtotal, 3600);
        assert.strictEqual(order.body.total, 3240);
    });
});

test('leaves out and does not reserve an item patched to 0', async () => {
    test.setTimeout(60000);
    const mugBefore = await stock('MUG-1');
    const teeBefore = await stock('TEE-1');
    assert.ok(mugBefore >= 2, `MUG-1 stock is ${mugBefore}, need 2 for this test`);

    const cartId = await cartWith([{ sku: 'MUG-1', qty: 2 }, { sku: 'TEE-1', qty: 1 }]);
    assert.strictEqual((await patchItem(cartId, 'TEE-1', { qty: 0 })).status, 200);

    const placed = await checkout({ cartId });
    assert.strictEqual(placed.status, 201, `checkout status code: ${JSON.stringify(placed.body)}`);
    assert.deepStrictEqual(placed.body.items, [{ sku: 'MUG-1', qty: 2 }]);
    assert.strictEqual(placed.body.subtotal, 2400);
    assert.strictEqual(placed.body.total, 2400);

    assert.strictEqual(await stock('TEE-1'), teeBefore, 'TEE-1 available unchanged');
    assert.strictEqual(await stock('MUG-1'), mugBefore - 2, 'MUG-1 available drops by 2');
});

test('refuses a cart emptied with PATCH qty 0 and places no order', async () => {
    test.setTimeout(60000);
    const cartId = await cartWith([{ sku: 'MUG-1', qty: 2 }]);
    assert.strictEqual((await patchItem(cartId, 'MUG-1', { qty: 0 })).status, 200);
    const since = await lastOrderId();

    const r = await checkout({ cartId });
    assert.strictEqual(r.status, 400);
    assert.deepStrictEqual(r.body, { error: 'cart is empty' });
    assert.deepStrictEqual(await ordersForCartSince(since, cartId), [], 'no order for this cart');
});

test('refuses a patched quantity above stock with 409 and keeps the cart', async () => {
    test.setTimeout(60000);
    assert.strictEqual(await stock('CAP-1'), 0, 'CAP-1 has no stock');
    const cartId = await cartWith([{ sku: 'CAP-1', qty: 1 }]);
    assert.strictEqual((await patchItem(cartId, 'CAP-1', { qty: 2 })).status, 200);
    const since = await lastOrderId();

    const r = await checkout({ cartId });
    assert.strictEqual(r.status, 409);
    assert.match(r.body.error, /CAP-1/);
    assert.match(r.body.error, /not enough stock/);

    const cart = await getCart(cartId);
    assert.deepStrictEqual(cart.body.items, [{ sku: 'CAP-1', qty: 2 }]);
    assert.deepStrictEqual(await ordersForCartSince(since, cartId), [], 'no order for this cart');
});

test('refuses checkout of a cart that does not exist', async () => {
    const unknown = await checkout({ cartId: '999999' });
    assert.strictEqual(unknown.status, 404);
    assert.deepStrictEqual(unknown.body, { error: 'cart not found' });

    const missing = await checkout({});
    assert.strictEqual(missing.status, 404);
    assert.deepStrictEqual(missing.body, { error: 'cart not found' });
});
