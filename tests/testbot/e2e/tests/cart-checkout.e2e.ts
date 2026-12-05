// Checkout API for carts shaped by the cart quantity change: quantities set with
// PATCH /api/carts/:id/items/:sku, items removed by qty 0, and the 10-per-item cap
// on add and set (Pasted text AC1). Started from a Skyramp integration draft.
//
// Each checkout here reserves stock in the inventory service, which has no route
// to give it back; the tests check the change in stock, never its absolute level.
// Tests in this file run one after another, so those deltas are their own.
import { test, expect } from "@playwright/test";
import { SkyrampClient, getBaseUrl } from "@skyramp/skyramp";

// URL for test requests
const URL_localhost = getBaseUrl("SKYRAMP_TEST_SERVICE_URL_API", "http://localhost:3000");
const URL_inventory = getBaseUrl("SKYRAMP_TEST_SERVICE_URL_INVENTORY", "http://localhost:4000");

const CAP_ERROR = "at most 10 of one item";

// Invocation of Skyramp Client
const client = new SkyrampClient();

type Answer = { status: number; body: any };

async function send(method: string, path: string, body?: unknown, url = URL_localhost): Promise<Answer> {
    const response: any = await client.sendRequest({
        url,
        path,
        method,
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const text = response.responseBody || "";
    let parsed: any = text;
    try {
        parsed = text ? JSON.parse(text) : null;
    } catch {
        // keep the raw text for the failure message
    }
    return { status: response.statusCode, body: parsed };
}

async function stock(sku: string): Promise<number> {
    const r = await send("GET", `/stock/${sku}`, undefined, URL_inventory);
    expect(r.status, `inventory stock of ${sku}`).toBe(200);
    return r.body.available;
}

async function newCart(): Promise<string> {
    const r = await send("POST", "/api/carts", {});
    expect(r.status).toBe(201);
    return r.body.id;
}

async function add(cartId: string, sku: string, qty: number): Promise<Answer> {
    return send("POST", `/api/carts/${cartId}/items`, { sku, qty });
}

async function setQty(cartId: string, sku: string, body: unknown): Promise<Answer> {
    return send("PATCH", `/api/carts/${cartId}/items/${sku}`, body);
}

async function getCart(cartId: string): Promise<Answer> {
    return send("GET", `/api/carts/${cartId}`);
}

async function checkout(cartId: string): Promise<Answer> {
    return send("POST", "/api/checkout", { cartId });
}

// A cart that was not checked out keeps its lines; empty it so the in-memory cart holds nothing.
const openCarts: string[] = [];
async function cart(): Promise<string> {
    const id = await newCart();
    openCarts.push(id);
    return id;
}
test.afterEach(async () => {
    for (const id of openCarts.splice(0)) {
        const c = await getCart(id);
        for (const item of (c.body && c.body.items) || []) {
            await send("DELETE", `/api/carts/${id}/items/${item.sku}`);
        }
    }
});

test.describe("checkout of carts edited with PATCH", () => {
    test("checkout orders and reserves the patched quantity, and the order read back keeps it", async () => {
        const before = await stock("MUG-1");
        const id = await cart();
        expect((await add(id, "MUG-1", 2)).status).toBe(201);
        expect((await send("POST", `/api/carts/${id}/promo`, { code: "SAVE10" })).status).toBe(200);
        const patched = await setQty(id, "MUG-1", { qty: 5 });
        expect(patched.status).toBe(200);
        expect(patched.body.items).toEqual([{ sku: "MUG-1", qty: 5 }]);

        const placed = await checkout(id);
        expect(placed.status).toBe(201);
        expect(placed.body.items).toEqual([{ sku: "MUG-1", qty: 5 }]);
        expect(placed.body.cartId).toBe(id);
        expect(placed.body.promo).toBe("SAVE10");
        expect(placed.body.subtotal).toBe(6000);
        expect(placed.body.discount).toBe(600);
        expect(placed.body.total).toBe(5400);
        expect(await stock("MUG-1")).toBe(before - 5);
        const after = await getCart(id);
        expect(after.status).toBe(200);
        expect(after.body.items).toEqual([]);
        expect(after.body.promo).toBeNull();

        await test.step("the order read back matches the checkout and a later PATCH does not change it", async () => {
            const order = await send("GET", `/api/orders/${placed.body.id}`);
            expect.soft(order.status).toBe(200);
            expect.soft(order.body).toEqual(placed.body);
            const late = await setQty(id, "MUG-1", { qty: 1 });
            expect.soft(late.status).toBe(404);
            expect.soft(late.body).toEqual({ error: "item not in cart" });
            const again = await send("GET", `/api/orders/${placed.body.id}`);
            expect.soft(again.status).toBe(200);
            expect.soft(again.body).toEqual(placed.body);
            expect.soft(again.body.items).toEqual([{ sku: "MUG-1", qty: 5 }]);
        });
    });

    test("an item set to qty 0 is neither ordered nor reserved", async () => {
        const mug = await stock("MUG-1");
        const tee = await stock("TEE-1");
        const id = await cart();
        expect((await add(id, "MUG-1", 1)).status).toBe(201);
        expect((await add(id, "TEE-1", 1)).status).toBe(201);
        const removed = await setQty(id, "TEE-1", { qty: 0 });
        expect(removed.status).toBe(200);
        expect(removed.body.items).toEqual([{ sku: "MUG-1", qty: 1 }]);

        const placed = await checkout(id);
        expect(placed.status).toBe(201);
        expect(placed.body.items).toEqual([{ sku: "MUG-1", qty: 1 }]);
        expect(placed.body.subtotal).toBe(1200);
        expect(placed.body.discount).toBe(0);
        expect(placed.body.total).toBe(1200);
        expect(await stock("MUG-1")).toBe(mug - 1);
        expect(await stock("TEE-1")).toBe(tee);
    });

    test("a cart whose only item was set to qty 0 is refused as empty, like a new cart", async () => {
        const tee = await stock("TEE-1");
        const id = await cart();
        expect((await add(id, "TEE-1", 1)).status).toBe(201);
        expect((await setQty(id, "TEE-1", { qty: 0 })).status).toBe(200);

        const emptied = await checkout(id);
        const fresh = await checkout(await cart());
        expect(emptied.status).toBe(400);
        expect(emptied.body).toEqual({ error: "cart is empty" });
        expect(emptied.status).toBe(fresh.status);
        expect(emptied.body).toEqual(fresh.body);
        expect(await stock("TEE-1")).toBe(tee);
    });

    test("a cart holding 10 of one item, the most allowed, checks out", async () => {
        const before = await stock("MUG-1");
        const id = await cart();
        expect((await add(id, "MUG-1", 1)).status).toBe(201);
        const patched = await setQty(id, "MUG-1", { qty: 10 });
        expect(patched.status).toBe(200);

        const placed = await checkout(id);
        expect(placed.status).toBe(201);
        expect(placed.body.items).toEqual([{ sku: "MUG-1", qty: 10 }]);
        expect(placed.body.subtotal).toBe(12000);
        expect(placed.body.total).toBe(12000);
        expect(await stock("MUG-1")).toBe(before - 10);
    });

    test("a PATCH refused for going over 10 leaves the earlier quantity, which checkout orders", async () => {
        const before = await stock("MUG-1");
        const id = await cart();
        expect((await add(id, "MUG-1", 3)).status).toBe(201);
        const refused = await setQty(id, "MUG-1", { qty: 11 });
        expect(refused.status).toBe(400);
        expect(refused.body.error).toContain(CAP_ERROR);
        expect((await getCart(id)).body.items).toEqual([{ sku: "MUG-1", qty: 3 }]);

        const placed = await checkout(id);
        expect(placed.status).toBe(201);
        expect(placed.body.items).toEqual([{ sku: "MUG-1", qty: 3 }]);
        expect(placed.body.subtotal).toBe(3600);
        expect(await stock("MUG-1")).toBe(before - 3);
    });

    test("an add refused for taking an item over 10 leaves the earlier quantity, which checkout orders", async () => {
        const before = await stock("TEE-1");
        const id = await cart();
        expect((await add(id, "TEE-1", 6)).status).toBe(201);
        const refused = await add(id, "TEE-1", 5);
        expect(refused.status).toBe(400);
        expect(refused.body.error).toContain(CAP_ERROR);

        const placed = await checkout(id);
        expect(placed.status).toBe(201);
        expect(placed.body.items).toEqual([{ sku: "TEE-1", qty: 6 }]);
        expect(placed.body.subtotal).toBe(15000);
        expect(await stock("TEE-1")).toBe(before - 6);
    });

    test("two adds of the same item are ordered as one line with the summed quantity", async () => {
        const before = await stock("MUG-1");
        const id = await cart();
        expect((await add(id, "MUG-1", 1)).status).toBe(201);
        const merged = await add(id, "MUG-1", 2);
        expect(merged.status).toBe(201);
        expect(merged.body.items).toEqual([{ sku: "MUG-1", qty: 3 }]);

        const placed = await checkout(id);
        expect(placed.status).toBe(201);
        expect(placed.body.items).toEqual([{ sku: "MUG-1", qty: 3 }]);
        expect(placed.body.subtotal).toBe(3600);
        expect(await stock("MUG-1")).toBe(before - 3);
    });

    test("a PATCH with qty null is refused and the item is still ordered", async () => {
        const before = await stock("MUG-1");
        const id = await cart();
        expect((await add(id, "MUG-1", 2)).status).toBe(201);
        const refused = await setQty(id, "MUG-1", { qty: null });
        expect.soft(refused.status).toBe(400);
        expect.soft((await getCart(id)).body.items).toEqual([{ sku: "MUG-1", qty: 2 }]);

        const placed = await checkout(id);
        expect(placed.status).toBe(201);
        expect(placed.body.items).toEqual([{ sku: "MUG-1", qty: 2 }]);
        expect(placed.body.subtotal).toBe(2400);
        expect(await stock("MUG-1")).toBe(before - 2);
    });

    test("a PATCH with an empty-string qty is refused and the item stays in the cart", async () => {
        const id = await cart();
        expect((await add(id, "TEE-1", 1)).status).toBe(201);
        const refused = await setQty(id, "TEE-1", { qty: "" });
        expect.soft(refused.status).toBe(400);
        expect.soft((await getCart(id)).body.items).toEqual([{ sku: "TEE-1", qty: 1 }]);
    });
});

test.describe("PATCH /api/carts/:id/items/:sku", () => {
    test("sets the quantity and answers the cart with recomputed totals", async () => {
        const id = await cart();
        expect((await add(id, "MUG-1", 2)).status).toBe(201);
        const patched = await setQty(id, "MUG-1", { qty: 4 });
        expect(patched.status).toBe(200);
        expect(patched.body.id).toBe(id);
        expect(patched.body.items).toEqual([{ sku: "MUG-1", qty: 4 }]);
        expect(patched.body.subtotal).toBe(4800);
        expect(patched.body.discount).toBe(0);
        expect(patched.body.total).toBe(4800);
        const read = await getCart(id);
        expect(read.status).toBe(200);
        expect(read.body).toEqual(patched.body);
    });

    test("qty 0 removes the item", async () => {
        const id = await cart();
        expect((await add(id, "MUG-1", 1)).status).toBe(201);
        expect((await add(id, "TEE-1", 1)).status).toBe(201);
        const removed = await setQty(id, "TEE-1", { qty: 0 });
        expect(removed.status).toBe(200);
        expect(removed.body.items).toEqual([{ sku: "MUG-1", qty: 1 }]);
        expect(removed.body.subtotal).toBe(1200);
        const read = await getCart(id);
        expect(read.body.items).toEqual([{ sku: "MUG-1", qty: 1 }]);
    });

    test("accepts 10 and refuses 11, leaving the cart unchanged", async () => {
        const id = await cart();
        expect((await add(id, "MUG-1", 1)).status).toBe(201);
        const ten = await setQty(id, "MUG-1", { qty: 10 });
        expect(ten.status).toBe(200);
        expect(ten.body.items).toEqual([{ sku: "MUG-1", qty: 10 }]);
        const eleven = await setQty(id, "MUG-1", { qty: 11 });
        expect(eleven.status).toBe(400);
        expect(eleven.body.error).toContain(CAP_ERROR);
        expect((await getCart(id)).body.items).toEqual([{ sku: "MUG-1", qty: 10 }]);
    });

    test("refuses a qty that is not a whole number 0 or more, leaving the cart unchanged", async () => {
        const id = await cart();
        expect((await add(id, "MUG-1", 2)).status).toBe(201);
        for (const body of [{ qty: -1 }, { qty: 1.5 }, { qty: "abc" }, {}]) {
            const refused = await setQty(id, "MUG-1", body);
            expect.soft(refused.status, `PATCH ${JSON.stringify(body)}`).toBe(400);
            expect.soft((await getCart(id)).body.items, `cart after PATCH ${JSON.stringify(body)}`).toEqual([{ sku: "MUG-1", qty: 2 }]);
        }
    });

    test("answers 404 for an item not in the cart and for an unknown cart, as DELETE does", async () => {
        const id = await cart();
        expect((await add(id, "MUG-1", 1)).status).toBe(201);
        const patched = await setQty(id, "TEE-1", { qty: 2 });
        const deleted = await send("DELETE", `/api/carts/${id}/items/TEE-1`);
        expect(patched.status).toBe(404);
        expect(patched.body).toEqual({ error: "item not in cart" });
        expect(patched.status).toBe(deleted.status);
        expect(patched.body).toEqual(deleted.body);
        expect((await getCart(id)).body.items).toEqual([{ sku: "MUG-1", qty: 1 }]);

        const unknown = await setQty("999999", "MUG-1", { qty: 2 });
        expect(unknown.status).toBe(404);
        expect(unknown.body).toEqual({ error: "cart not found" });
    });
});

test.describe("POST /api/carts/:id/items", () => {
    test("refuses an add that takes one item over 10 and accepts a merge up to 10", async () => {
        const id = await cart();
        expect((await add(id, "MUG-1", 6)).status).toBe(201);
        const merged = await add(id, "MUG-1", 4);
        expect(merged.status).toBe(201);
        expect(merged.body.items).toEqual([{ sku: "MUG-1", qty: 10 }]);
        const refused = await add(id, "MUG-1", 1);
        expect(refused.status).toBe(400);
        expect(refused.body.error).toContain(CAP_ERROR);
        expect((await getCart(id)).body.items).toEqual([{ sku: "MUG-1", qty: 10 }]);

        const other = await cart();
        const tooMany = await add(other, "MUG-1", 11);
        expect(tooMany.status).toBe(400);
        expect(tooMany.body.error).toContain(CAP_ERROR);
        expect((await getCart(other)).body.items).toEqual([]);
    });
});
