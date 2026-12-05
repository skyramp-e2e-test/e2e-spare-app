// What POST /api/checkout does with carts whose quantities were set, removed or capped
// through PATCH /api/carts/:id/items/:sku and the per-item cap of 10 (Pasted text AC1).
// Started from a Skyramp integration draft (sendRequest calls kept in ./shop-api.ts).
//
// Stock is global and in memory in the inventory service and every checkout consumes it:
// these tests read GET /stock/:sku before and after each checkout and assert the difference.
import { test } from "@skyramp/skyramp";
import assert from "assert";
import { addItem, createCart, getCart, getItems, send, setQty, stockOf } from "./shop-api";

const CAP_ERROR = "at most 10 of one item per cart";

async function checkout(cartId: string) {
    return send("POST", "/api/checkout", { cartId });
}

test.describe("checkout after a cart quantity change", () => {
    test("orders and reserves the quantity PATCH set, not the one first added", async () => {
        test.setTimeout(60000);
        const cartId = await createCart();
        assert.strictEqual((await addItem(cartId, "MUG-1", 1)).status, 201);
        const patched = await setQty(cartId, "MUG-1", { qty: 3 });
        assert.strictEqual(patched.status, 200, "PATCH status");
        assert.deepStrictEqual(patched.body.items, [{ sku: "MUG-1", qty: 3 }]);

        const before = await stockOf("MUG-1");
        const r = await checkout(cartId);
        const after = await stockOf("MUG-1");

        assert.strictEqual(r.status, 201, "checkout status");
        assert.strictEqual(r.body.cartId, cartId);
        assert.deepStrictEqual(r.body.items, [{ sku: "MUG-1", qty: 3 }]);
        assert.strictEqual(r.body.subtotal, 3600);
        assert.strictEqual(r.body.discount, 0);
        assert.strictEqual(r.body.total, 3600);
        assert.strictEqual(before - after, 3, "MUG-1 stock reserved");

        const order = await send("GET", "/api/orders/{orders}", undefined, { orders: String(r.body.id) });
        assert.strictEqual(order.status, 200, "GET order status");
        assert.deepStrictEqual(order.body, r.body);

        assert.deepStrictEqual(await getItems(cartId), []);
    });

    test("skips a line set to 0 and still orders the other lines", async () => {
        test.setTimeout(60000);
        const cartId = await createCart();
        assert.strictEqual((await addItem(cartId, "MUG-1", 1)).status, 201);
        assert.strictEqual((await addItem(cartId, "TEE-1", 1)).status, 201);
        const patched = await setQty(cartId, "TEE-1", { qty: 0 });
        assert.strictEqual(patched.status, 200, "PATCH status");
        assert.deepStrictEqual(patched.body.items, [{ sku: "MUG-1", qty: 1 }]);

        const mugBefore = await stockOf("MUG-1");
        const teeBefore = await stockOf("TEE-1");
        const r = await checkout(cartId);
        const mugAfter = await stockOf("MUG-1");
        const teeAfter = await stockOf("TEE-1");

        assert.strictEqual(r.status, 201, "checkout status");
        assert.deepStrictEqual(r.body.items, [{ sku: "MUG-1", qty: 1 }]);
        assert.strictEqual(r.body.subtotal, 1200);
        assert.strictEqual(r.body.total, 1200);
        assert.strictEqual(teeBefore - teeAfter, 0, "TEE-1 stock untouched");
        assert.strictEqual(mugBefore - mugAfter, 1, "MUG-1 stock reserved");
    });

    test("refuses a cart emptied by setting its only line to 0, like any empty cart", async () => {
        test.setTimeout(60000);
        const cartId = await createCart();
        assert.strictEqual((await addItem(cartId, "MUG-1", 2)).status, 201);
        const patched = await setQty(cartId, "MUG-1", { qty: 0 });
        assert.strictEqual(patched.status, 200, "PATCH status");
        assert.deepStrictEqual(patched.body.items, []);

        const before = await stockOf("MUG-1");
        const r = await checkout(cartId);
        const fresh = await checkout(await createCart());
        const after = await stockOf("MUG-1");

        assert.strictEqual(r.status, 400, "checkout status");
        assert.deepStrictEqual(r.body, { error: "cart is empty" });
        assert.strictEqual(fresh.status, r.status, "same status as a never-filled cart");
        assert.deepStrictEqual(fresh.body, r.body, "same error as a never-filled cart");
        assert.strictEqual(before - after, 0, "MUG-1 stock unchanged");
        // The cart is not turned into an order: it keeps its id and stays empty.
        const cart = await getCart(cartId);
        assert.strictEqual(cart.status, 200);
        assert.deepStrictEqual(cart.body.items, []);
    });

    test("checks out a cart holding exactly the cap of 10 set with PATCH", async () => {
        test.setTimeout(60000);
        const cartId = await createCart();
        assert.strictEqual((await addItem(cartId, "MUG-1", 1)).status, 201);
        const patched = await setQty(cartId, "MUG-1", { qty: 10 });
        assert.strictEqual(patched.status, 200, "PATCH status");
        assert.deepStrictEqual(patched.body.items, [{ sku: "MUG-1", qty: 10 }]);

        const before = await stockOf("MUG-1");
        const r = await checkout(cartId);
        const after = await stockOf("MUG-1");

        assert.strictEqual(r.status, 201, "checkout status");
        assert.deepStrictEqual(r.body.items, [{ sku: "MUG-1", qty: 10 }]);
        assert.strictEqual(r.body.subtotal, 12000);
        assert.strictEqual(r.body.total, 12000);
        assert.strictEqual(before - after, 10, "MUG-1 stock reserved");
    });

    test("orders the earlier quantity after refused over-the-cap PATCH and add", async () => {
        test.setTimeout(60000);
        const cartId = await createCart();
        assert.strictEqual((await addItem(cartId, "MUG-1", 4)).status, 201);

        const overPatch = await setQty(cartId, "MUG-1", { qty: 11 });
        assert.strictEqual(overPatch.status, 400, "PATCH to 11 status");
        assert.deepStrictEqual(overPatch.body, { error: CAP_ERROR });
        const overAdd = await addItem(cartId, "MUG-1", 7);
        assert.strictEqual(overAdd.status, 400, "add 7 to 4 status");
        assert.deepStrictEqual(overAdd.body, { error: CAP_ERROR });
        assert.deepStrictEqual(await getItems(cartId), [{ sku: "MUG-1", qty: 4 }]);

        const before = await stockOf("MUG-1");
        const r = await checkout(cartId);
        const after = await stockOf("MUG-1");

        assert.strictEqual(r.status, 201, "checkout status");
        assert.deepStrictEqual(r.body.items, [{ sku: "MUG-1", qty: 4 }]);
        assert.strictEqual(r.body.subtotal, 4800);
        assert.strictEqual(before - after, 4, "MUG-1 stock reserved");
    });

    test("applies the cart promo to the subtotal of the quantity PATCH set", async () => {
        test.setTimeout(60000);
        const cartId = await createCart();
        assert.strictEqual((await addItem(cartId, "MUG-1", 1)).status, 201);
        const promo = await send("POST", "/api/carts/{carts}/promo", { code: "SAVE10" }, { carts: cartId });
        assert.strictEqual(promo.status, 200, "promo status");
        assert.strictEqual((await setQty(cartId, "MUG-1", { qty: 2 })).status, 200, "PATCH status");

        const cart = await getCart(cartId);
        assert.strictEqual(cart.status, 200);
        assert.strictEqual(cart.body.subtotal, 2400);
        assert.strictEqual(cart.body.discount, 240);
        assert.strictEqual(cart.body.total, 2160);

        const before = await stockOf("MUG-1");
        const r = await checkout(cartId);
        const after = await stockOf("MUG-1");

        assert.strictEqual(r.status, 201, "checkout status");
        assert.deepStrictEqual(r.body.items, [{ sku: "MUG-1", qty: 2 }]);
        assert.strictEqual(r.body.promo, "SAVE10");
        assert.strictEqual(r.body.subtotal, 2400);
        assert.strictEqual(r.body.discount, 240);
        assert.strictEqual(r.body.total, 2160);
        assert.strictEqual(r.body.total, r.body.subtotal - r.body.discount);
        assert.deepStrictEqual(
            [r.body.subtotal, r.body.discount, r.body.total],
            [cart.body.subtotal, cart.body.discount, cart.body.total],
            "order figures match the cart's",
        );
        assert.strictEqual(before - after, 2, "MUG-1 stock reserved");
    });

    test("a PATCH with a null or empty qty is refused and does not drop the item from checkout", async () => {
        test.setTimeout(60000);
        const cartId = await createCart();
        assert.strictEqual((await addItem(cartId, "MUG-1", 2)).status, 201);

        // Missing qty: the refusal the null and empty-string bodies are expected to match.
        const missingCart = await createCart();
        assert.strictEqual((await addItem(missingCart, "MUG-1", 2)).status, 201);
        const missing = await setQty(missingCart, "MUG-1", {});
        assert.strictEqual(missing.status, 400, "PATCH {} status");
        assert.deepStrictEqual(await getItems(missingCart), [{ sku: "MUG-1", qty: 2 }]);

        const emptyCart = await createCart();
        assert.strictEqual((await addItem(emptyCart, "MUG-1", 2)).status, 201);
        const empty = await setQty(emptyCart, "MUG-1", { qty: "" });
        const nul = await setQty(cartId, "MUG-1", { qty: null });

        assert.strictEqual(nul.status, 400, "PATCH {qty: null} status");
        assert.deepStrictEqual(nul.body, missing.body, "null refused like a missing qty");
        assert.deepStrictEqual(await getItems(cartId), [{ sku: "MUG-1", qty: 2 }]);
        assert.strictEqual(empty.status, 400, "PATCH {qty: \"\"} status");
        assert.deepStrictEqual(empty.body, missing.body, "empty string refused like a missing qty");
        assert.deepStrictEqual(await getItems(emptyCart), [{ sku: "MUG-1", qty: 2 }]);

        const before = await stockOf("MUG-1");
        const r = await checkout(cartId);
        const after = await stockOf("MUG-1");
        assert.strictEqual(r.status, 201, "checkout status");
        assert.deepStrictEqual(r.body.items, [{ sku: "MUG-1", qty: 2 }]);
        assert.strictEqual(before - after, 2, "MUG-1 stock reserved");
    });
});
