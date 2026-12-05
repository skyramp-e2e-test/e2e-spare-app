// PATCH /api/carts/:id/items/:sku (set a line's quantity, 0 removes it) and the cap of
// 10 of one item per cart, also enforced by POST /api/carts/:id/items.
// Started from a Skyramp integration draft (sendRequest calls kept in ./shop-api.ts).
// These tests never check out, so they do not touch inventory stock.
import { test } from "@skyramp/skyramp";
import assert from "assert";
import { addItem, createCart, getCart, getItems, send, setQty } from "./shop-api";

const CAP_ERROR = "at most 10 of one item per cart";

test.describe("cart item quantity", () => {
    test("PATCH sets a line's quantity and answers the recomputed cart", async () => {
        test.setTimeout(60000);
        const cartId = await createCart();
        assert.strictEqual((await addItem(cartId, "MUG-1", 1)).status, 201);

        const r = await setQty(cartId, "MUG-1", { qty: 3 });
        assert.strictEqual(r.status, 200, "PATCH status");
        assert.strictEqual(r.body.id, cartId);
        assert.deepStrictEqual(r.body.items, [{ sku: "MUG-1", qty: 3 }]);
        assert.strictEqual(r.body.subtotal, 3600);
        assert.strictEqual(r.body.discount, 0);
        assert.strictEqual(r.body.total, 3600);

        const cart = await getCart(cartId);
        assert.strictEqual(cart.status, 200);
        assert.deepStrictEqual(cart.body.items, [{ sku: "MUG-1", qty: 3 }]);
        assert.strictEqual(cart.body.subtotal, 3600);
        assert.strictEqual(cart.body.total, 3600);
    });

    test("PATCH with qty 0 removes the line", async () => {
        test.setTimeout(60000);
        const cartId = await createCart();
        assert.strictEqual((await addItem(cartId, "MUG-1", 2)).status, 201);
        assert.strictEqual((await addItem(cartId, "TEE-1", 1)).status, 201);

        const r = await setQty(cartId, "MUG-1", { qty: 0 });
        assert.strictEqual(r.status, 200, "PATCH status");
        assert.deepStrictEqual(r.body.items, [{ sku: "TEE-1", qty: 1 }]);

        const cart = await getCart(cartId);
        assert.deepStrictEqual(cart.body.items, [{ sku: "TEE-1", qty: 1 }]);
        assert.strictEqual(cart.body.subtotal, 2500);
        assert.strictEqual(cart.body.total, 2500);
    });

    test("PATCH above 10 is refused and the line keeps its quantity; 10 is accepted", async () => {
        test.setTimeout(60000);
        const cartId = await createCart();
        assert.strictEqual((await addItem(cartId, "MUG-1", 4)).status, 201);

        const over = await setQty(cartId, "MUG-1", { qty: 11 });
        assert.strictEqual(over.status, 400, "PATCH 11 status");
        assert.deepStrictEqual(over.body, { error: CAP_ERROR });
        assert.deepStrictEqual(await getItems(cartId), [{ sku: "MUG-1", qty: 4 }]);

        const atCap = await setQty(cartId, "MUG-1", { qty: 10 });
        assert.strictEqual(atCap.status, 200, "PATCH 10 status");
        assert.deepStrictEqual(atCap.body.items, [{ sku: "MUG-1", qty: 10 }]);
        assert.deepStrictEqual(await getItems(cartId), [{ sku: "MUG-1", qty: 10 }]);
    });

    test("PATCH with a qty that is not a whole number 0 or more is refused and the line keeps its quantity", async () => {
        test.setTimeout(60000);
        const cartId = await createCart();
        assert.strictEqual((await addItem(cartId, "MUG-1", 2)).status, 201);

        const bodies: Array<[string, unknown]> = [
            ["negative", { qty: -1 }],
            ["fraction", { qty: 2.5 }],
            ["text", { qty: "abc" }],
            ["missing", {}],
            ["null", { qty: null }],
        ];
        for (const [label, body] of bodies) {
            const r = await setQty(cartId, "MUG-1", body);
            assert.strictEqual(r.status, 400, `PATCH ${label} qty status`);
            assert.deepStrictEqual(await getItems(cartId), [{ sku: "MUG-1", qty: 2 }], `line after ${label} qty`);
        }
    });

    test("PATCH of a sku not in the cart or on a missing cart is answered 404 like DELETE", async () => {
        test.setTimeout(60000);
        const cartId = await createCart();
        assert.strictEqual((await addItem(cartId, "MUG-1", 2)).status, 201);

        const patchMissingItem = await setQty(cartId, "TEE-1", { qty: 1 });
        const deleteMissingItem = await send("DELETE", "/api/carts/{carts}/items/{items}", undefined, { carts: cartId, items: "TEE-1" });
        assert.strictEqual(patchMissingItem.status, 404, "PATCH missing item status");
        assert.deepStrictEqual(patchMissingItem.body, { error: "item not in cart" });
        assert.strictEqual(deleteMissingItem.status, patchMissingItem.status, "same status as DELETE");
        assert.deepStrictEqual(deleteMissingItem.body, patchMissingItem.body, "same error as DELETE");

        const patchMissingCart = await setQty("99999", "MUG-1", { qty: 1 });
        assert.strictEqual(patchMissingCart.status, 404, "PATCH missing cart status");
        assert.deepStrictEqual(patchMissingCart.body, { error: "cart not found" });

        assert.deepStrictEqual(await getItems(cartId), [{ sku: "MUG-1", qty: 2 }]);
    });

    test("adding past 10 of one item is refused and the line is unchanged; reaching 10 is accepted", async () => {
        test.setTimeout(60000);
        const cartId = await createCart();
        assert.strictEqual((await addItem(cartId, "MUG-1", 4)).status, 201);

        const over = await addItem(cartId, "MUG-1", 7);
        assert.strictEqual(over.status, 400, "add 7 to 4 status");
        assert.deepStrictEqual(over.body, { error: CAP_ERROR });
        assert.deepStrictEqual(await getItems(cartId), [{ sku: "MUG-1", qty: 4 }]);

        const toCap = await addItem(cartId, "MUG-1", 6);
        assert.strictEqual(toCap.status, 201, "add 6 to 4 status");
        assert.deepStrictEqual(toCap.body.items, [{ sku: "MUG-1", qty: 10 }]);

        const past = await addItem(cartId, "MUG-1", 1);
        assert.strictEqual(past.status, 400, "add 1 to 10 status");
        assert.deepStrictEqual(past.body, { error: CAP_ERROR });
        assert.deepStrictEqual(await getItems(cartId), [{ sku: "MUG-1", qty: 10 }]);
    });

    test("adding the same sku twice under the cap accumulates into one line", async () => {
        test.setTimeout(60000);
        const cartId = await createCart();
        assert.strictEqual((await addItem(cartId, "MUG-1", 2)).status, 201);
        const second = await addItem(cartId, "MUG-1", 3);
        assert.strictEqual(second.status, 201, "second add status");
        assert.deepStrictEqual(second.body.items, [{ sku: "MUG-1", qty: 5 }]);

        const cart = await getCart(cartId);
        assert.deepStrictEqual(cart.body.items, [{ sku: "MUG-1", qty: 5 }]);
        assert.strictEqual(cart.body.subtotal, 6000);
    });
});
