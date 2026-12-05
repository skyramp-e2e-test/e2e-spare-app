// Cart items: PATCH /api/carts/:id/items/:sku sets a quantity, and both PATCH and
// POST /api/carts/:id/items keep at most 10 of one item per cart. Started from a Skyramp integration draft.
import { test } from '@skyramp/skyramp';
import assert from 'assert';
import { addItem, cartWith, createCart, getCart, patchItem, send } from '../shop-api';

const CAP_ERROR = { error: 'at most 10 of one item per cart' };
const PATCH_QTY_ERROR = { error: 'qty must be a whole number, 0 or more' };

async function itemsOf(cartId: string) {
    const r = await getCart(cartId);
    assert.strictEqual(r.status, 200, 'GET cart status code');
    return r.body.items;
}

test.describe('PATCH /api/carts/:id/items/:sku', () => {
    test('sets the line quantity rather than adding to it, and the totals follow', async () => {
        const cartId = await cartWith([{ sku: 'MUG-1', qty: 2 }]);

        const r = await patchItem(cartId, 'MUG-1', { qty: 3 });
        assert.strictEqual(r.status, 200);
        assert.strictEqual(r.body.id, cartId);
        assert.deepStrictEqual(r.body.items, [{ sku: 'MUG-1', qty: 3 }]);
        assert.strictEqual(r.body.subtotal, 3600);
        assert.strictEqual(r.body.discount, 0);
        assert.strictEqual(r.body.total, 3600);
        assert.deepStrictEqual(await itemsOf(cartId), [{ sku: 'MUG-1', qty: 3 }]);

        const again = await patchItem(cartId, 'MUG-1', { qty: 3 });
        assert.strictEqual(again.status, 200);
        assert.deepStrictEqual(again.body.items, [{ sku: 'MUG-1', qty: 3 }]);

        const lower = await patchItem(cartId, 'MUG-1', { qty: 1 });
        assert.strictEqual(lower.status, 200);
        assert.deepStrictEqual(lower.body.items, [{ sku: 'MUG-1', qty: 1 }]);
        assert.strictEqual(lower.body.subtotal, 1200);
        assert.deepStrictEqual(await itemsOf(cartId), [{ sku: 'MUG-1', qty: 1 }]);
    });

    test('qty 0 removes the item and keeps the others', async () => {
        const cartId = await cartWith([{ sku: 'MUG-1', qty: 2 }, { sku: 'TEE-1', qty: 1 }]);

        const r = await patchItem(cartId, 'MUG-1', { qty: 0 });
        assert.strictEqual(r.status, 200);
        assert.deepStrictEqual(r.body.items, [{ sku: 'TEE-1', qty: 1 }]);
        assert.strictEqual(r.body.subtotal, 2500);
        assert.deepStrictEqual(await itemsOf(cartId), [{ sku: 'TEE-1', qty: 1 }]);

        const gone = await patchItem(cartId, 'MUG-1', { qty: 1 });
        assert.strictEqual(gone.status, 404);
        assert.deepStrictEqual(gone.body, { error: 'item not in cart' });
    });

    test('accepts exactly 10', async () => {
        const cartId = await cartWith([{ sku: 'MUG-1', qty: 2 }]);
        const r = await patchItem(cartId, 'MUG-1', { qty: 10 });
        assert.strictEqual(r.status, 200);
        assert.deepStrictEqual(r.body.items, [{ sku: 'MUG-1', qty: 10 }]);
        assert.strictEqual(r.body.subtotal, 12000);
    });

    test('refuses more than 10 and leaves the quantity as it was', async () => {
        const cartId = await cartWith([{ sku: 'MUG-1', qty: 2 }]);
        assert.strictEqual((await patchItem(cartId, 'MUG-1', { qty: 10 })).status, 200);
        for (const qty of [11, 100, 1000000000, '11']) {
            const r = await patchItem(cartId, 'MUG-1', { qty });
            assert.strictEqual(r.status, 400, `qty ${JSON.stringify(qty)}`);
            assert.deepStrictEqual(r.body, CAP_ERROR, `qty ${JSON.stringify(qty)}`);
            assert.deepStrictEqual(await itemsOf(cartId), [{ sku: 'MUG-1', qty: 10 }], `after qty ${JSON.stringify(qty)}`);
        }
    });

    test('refuses a negative, fractional or non-numeric quantity and leaves the quantity as it was', async () => {
        const cartId = await cartWith([{ sku: 'MUG-1', qty: 2 }]);
        for (const qty of [-1, 2.5, -0.5, 'abc', 'Infinity', {}, [1, 2]]) {
            const r = await patchItem(cartId, 'MUG-1', { qty });
            assert.strictEqual(r.status, 400, `qty ${JSON.stringify(qty)}`);
            assert.deepStrictEqual(r.body, PATCH_QTY_ERROR, `qty ${JSON.stringify(qty)}`);
            assert.deepStrictEqual(await itemsOf(cartId), [{ sku: 'MUG-1', qty: 2 }], `after qty ${JSON.stringify(qty)}`);
        }
    });

    test('refuses a missing qty or a missing body and keeps the item', async () => {
        for (const body of [{}, undefined]) {
            const cartId = await cartWith([{ sku: 'MUG-1', qty: 2 }]);
            const r = await patchItem(cartId, 'MUG-1', body);
            const label = body === undefined ? 'no body' : JSON.stringify(body);
            assert.strictEqual(r.status, 400, label);
            assert.deepStrictEqual(r.body, PATCH_QTY_ERROR, label);
            assert.deepStrictEqual(await itemsOf(cartId), [{ sku: 'MUG-1', qty: 2 }], `after ${label}`);
        }
    });

    // Each blank value gets its own test so one failing does not hide the others.
    for (const qty of [null, '', ' ', false, []]) {
        test(`refuses qty ${JSON.stringify(qty)} instead of deleting the item`, async () => {
            const cartId = await cartWith([{ sku: 'MUG-1', qty: 2 }]);
            const r = await patchItem(cartId, 'MUG-1', { qty });
            assert.strictEqual(r.status, 400, `answer: ${JSON.stringify(r.body)}`);
            assert.deepStrictEqual(r.body, PATCH_QTY_ERROR);
            assert.deepStrictEqual(await itemsOf(cartId), [{ sku: 'MUG-1', qty: 2 }]);
        });
    }

    test('answers 404 like DELETE for an item not in the cart and changes nothing', async () => {
        const cartId = await cartWith([{ sku: 'MUG-1', qty: 2 }]);
        const del = await send('DELETE', '/api/carts/{cart_id}/items/{sku}', { cart_id: cartId, sku: 'TEE-1' });
        assert.strictEqual(del.status, 404);
        assert.deepStrictEqual(del.body, { error: 'item not in cart' });
        for (const sku of ['TEE-1', 'NOPE-9', 'mug-1']) {
            const r = await patchItem(cartId, sku, { qty: 1 });
            assert.strictEqual(r.status, del.status, sku);
            assert.deepStrictEqual(r.body, del.body, sku);
        }
        assert.deepStrictEqual(await itemsOf(cartId), [{ sku: 'MUG-1', qty: 2 }]);
    });

    test('answers 404 like GET for a cart that does not exist', async () => {
        const get = await getCart('999999');
        assert.strictEqual(get.status, 404);
        assert.deepStrictEqual(get.body, { error: 'cart not found' });
        for (const cartId of ['999999', 'abc']) {
            const r = await patchItem(cartId, 'MUG-1', { qty: 1 });
            assert.strictEqual(r.status, 404, cartId);
            assert.deepStrictEqual(r.body, { error: 'cart not found' }, cartId);
        }
    });

    test('recomputes discount and total with the applied promo', async () => {
        const percent = await cartWith([{ sku: 'MUG-1', qty: 1 }]);
        assert.strictEqual((await send('POST', '/api/carts/{cart_id}/promo', { cart_id: percent }, { code: 'SAVE10' })).status, 200);
        const three = await patchItem(percent, 'MUG-1', { qty: 3 });
        assert.strictEqual(three.status, 200);
        assert.deepStrictEqual([three.body.subtotal, three.body.discount, three.body.total], [3600, 360, 3240]);
        const zero = await patchItem(percent, 'MUG-1', { qty: 0 });
        assert.strictEqual(zero.status, 200);
        assert.deepStrictEqual([zero.body.subtotal, zero.body.discount, zero.body.total], [0, 0, 0]);

        const amount = await cartWith([{ sku: 'MUG-1', qty: 2 }]);
        assert.strictEqual((await send('POST', '/api/carts/{cart_id}/promo', { cart_id: amount }, { code: 'FIVEOFF' })).status, 200);
        const one = await patchItem(amount, 'MUG-1', { qty: 1 });
        assert.strictEqual(one.status, 200);
        assert.deepStrictEqual([one.body.subtotal, one.body.discount, one.body.total], [1200, 500, 700]);
    });
});

test.describe('POST /api/carts/:id/items', () => {
    test('accepts up to exactly 10 of one item, fresh or on top of a line', async () => {
        const fresh = await createCart();
        const ten = await addItem(fresh, 'MUG-1', 10);
        assert.strictEqual(ten.status, 201);
        assert.deepStrictEqual(ten.body.items, [{ sku: 'MUG-1', qty: 10 }]);

        const topped = await cartWith([{ sku: 'MUG-1', qty: 8 }]);
        const two = await addItem(topped, 'MUG-1', 2);
        assert.strictEqual(two.status, 201);
        assert.deepStrictEqual(two.body.items, [{ sku: 'MUG-1', qty: 10 }]);
    });

    test('refuses going past 10 of one item and leaves the cart as it was', async () => {
        const empty = await createCart();
        const eleven = await addItem(empty, 'MUG-1', 11);
        assert.strictEqual(eleven.status, 400);
        assert.deepStrictEqual(eleven.body, CAP_ERROR);
        assert.deepStrictEqual(await itemsOf(empty), []);

        const eight = await cartWith([{ sku: 'MUG-1', qty: 8 }]);
        const three = await addItem(eight, 'MUG-1', 3);
        assert.strictEqual(three.status, 400);
        assert.deepStrictEqual(three.body, CAP_ERROR);
        assert.deepStrictEqual(await itemsOf(eight), [{ sku: 'MUG-1', qty: 8 }]);

        const full = await cartWith([{ sku: 'MUG-1', qty: 10 }]);
        const one = await addItem(full, 'MUG-1', 1);
        assert.strictEqual(one.status, 400);
        assert.deepStrictEqual(one.body, CAP_ERROR);
        assert.deepStrictEqual(await itemsOf(full), [{ sku: 'MUG-1', qty: 10 }]);

        const patched = await cartWith([{ sku: 'MUG-1', qty: 2 }]);
        assert.strictEqual((await patchItem(patched, 'MUG-1', { qty: 10 })).status, 200);
        const onMore = await addItem(patched, 'MUG-1', 1);
        assert.strictEqual(onMore.status, 400);
        assert.deepStrictEqual(onMore.body, CAP_ERROR);
        assert.deepStrictEqual(await itemsOf(patched), [{ sku: 'MUG-1', qty: 10 }]);
    });

    test('counts the limit per item: 10 of one does not stop 10 of another', async () => {
        const cartId = await cartWith([{ sku: 'MUG-1', qty: 10 }]);
        const r = await addItem(cartId, 'TEE-1', 10);
        assert.strictEqual(r.status, 201);
        assert.deepStrictEqual(r.body.items, [{ sku: 'MUG-1', qty: 10 }, { sku: 'TEE-1', qty: 10 }]);
        assert.strictEqual(r.body.subtotal, 37000);
    });

    test('adds more of an item to its existing line', async () => {
        const cartId = await createCart();
        assert.strictEqual((await addItem(cartId, 'MUG-1', 2)).status, 201);
        const r = await addItem(cartId, 'MUG-1', 3);
        assert.strictEqual(r.status, 201);
        assert.deepStrictEqual(r.body.items, [{ sku: 'MUG-1', qty: 5 }]);
        assert.strictEqual(r.body.subtotal, 6000);
        assert.deepStrictEqual(await itemsOf(cartId), [{ sku: 'MUG-1', qty: 5 }]);
    });
});
