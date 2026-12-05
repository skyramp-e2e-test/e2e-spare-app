// Checkout of carts whose quantities were set with PATCH /api/carts/:id/items/:sku, or added up to the
// per-item limit with POST. Started from a Skyramp integration draft (create cart, add, PATCH, checkout, order).
//
// Inventory stock lives in memory, is shared by every test and is never given back (there is no restock
// route), so each test reads GET {INVENTORY}/stock/<sku> before and after checkout and asserts on the
// difference. Across this file a fixed app uses at most 24 MUG-1 (of 25) and 10 TEE-1 (of 10): run it
// against a freshly started inventory service.
import { test, SkyrampClient, getBaseUrl } from "@skyramp/skyramp";
import { expect } from "@playwright/test";

// URL for test requests
const URL_localhost = getBaseUrl("SKYRAMP_TEST_SERVICE_URL_API", "http://localhost:3000");
const URL_inventory = getBaseUrl("SKYRAMP_TEST_SERVICE_URL_INVENTORY", "http://localhost:4000");

const MAX_ERROR = "at most 10 of one item per cart";
const QTY_ERROR = "qty must be a whole number, 0 or more";

type Answer = { status: number; body: any };

// Invocation of Skyramp Client
const client = new SkyrampClient();

async function send(method: string, path: string, body?: string, url: string = URL_localhost): Promise<Answer> {
    const response = await client.sendRequest({ url, path, method, ...(body === undefined ? {} : { body }) });
    let parsed: any = null;
    try {
        parsed = JSON.parse(response.responseBody);
    } catch {
        parsed = response.responseBody;
    }
    return { status: response.statusCode, body: parsed };
}

async function newCart(): Promise<string> {
    const cartsPostResponse = await send("POST", "/api/carts", "{}");
    expect(cartsPostResponse.status).toBe(201);
    expect(cartsPostResponse.body.items).toEqual([]);
    return cartsPostResponse.body.id;
}

async function addItem(cartId: string, sku: string, qty: number): Promise<Answer> {
    return send("POST", `/api/carts/${cartId}/items`, JSON.stringify({ sku, qty }));
}

async function patchItem(cartId: string, sku: string, body: string): Promise<Answer> {
    return send("PATCH", `/api/carts/${cartId}/items/${sku}`, body);
}

async function cartItems(cartId: string): Promise<Answer> {
    const r = await send("GET", `/api/carts/${cartId}`);
    expect(r.status).toBe(200);
    return r;
}

async function stock(sku: string): Promise<number> {
    const r = await send("GET", `/stock/${sku}`, undefined, URL_inventory);
    expect(r.status).toBe(200);
    return r.body.available;
}

async function checkout(cartId: string): Promise<Answer> {
    return send("POST", "/api/checkout", JSON.stringify({ cartId }));
}

// Order ids run 1, 2, 3, ...: the first id GET /api/orders answers 404 for is the next order's.
async function nextOrderId(): Promise<string> {
    for (let n = 1; n < 10000; n++) {
        const r = await send("GET", `/api/orders/${n}`);
        if (r.status === 404) return String(n);
    }
    throw new Error("no free order id below 10000");
}

test.describe("checkout of carts whose quantities were changed", () => {
    test("checkout reserves and orders the quantity set with PATCH", async () => {
        test.setTimeout(60000);
        const cartId = await newCart();
        expect((await addItem(cartId, "MUG-1", 1)).status).toBe(201);

        const itemsItemsPatchResponse = await patchItem(cartId, "MUG-1", JSON.stringify({ qty: 3 }));
        expect(itemsItemsPatchResponse.status).toBe(200);
        expect(itemsItemsPatchResponse.body.items).toEqual([{ sku: "MUG-1", qty: 3 }]);

        const before = await stock("MUG-1");
        const checkoutPostResponse = await checkout(cartId);
        const after = await stock("MUG-1");

        expect(checkoutPostResponse.status).toBe(201);
        const order = checkoutPostResponse.body;
        expect(order.cartId).toBe(cartId);
        expect(order.items).toEqual([{ sku: "MUG-1", qty: 3 }]);
        expect(order.subtotal).toBe(3600);
        expect(order.discount).toBe(0);
        expect(order.total).toBe(3600);
        expect(before - after).toBe(3);

        const ordersGetResponse = await send("GET", `/api/orders/${order.id}`);
        expect(ordersGetResponse.status).toBe(200);
        expect(ordersGetResponse.body).toEqual(order);
    });

    test("PATCH replaces the quantity and checkout prices the order and promo from it", async () => {
        test.setTimeout(60000);
        const cartId = await newCart();
        expect((await addItem(cartId, "MUG-1", 2)).status).toBe(201);
        const patched = await patchItem(cartId, "MUG-1", JSON.stringify({ qty: 5 }));
        expect(patched.status).toBe(200);
        expect(patched.body.items).toEqual([{ sku: "MUG-1", qty: 5 }]);
        expect((await send("POST", `/api/carts/${cartId}/promo`, JSON.stringify({ code: "SAVE10" }))).status).toBe(200);

        const before = await stock("MUG-1");
        const r = await checkout(cartId);
        const after = await stock("MUG-1");

        expect(r.status).toBe(201);
        expect(r.body.items).toEqual([{ sku: "MUG-1", qty: 5 }]);
        expect(r.body.promo).toBe("SAVE10");
        expect(r.body.subtotal).toBe(6000);
        expect(r.body.discount).toBe(600);
        expect(r.body.total).toBe(5400);
        expect(before - after).toBe(5);
    });

    test("PATCH qty 0 removes the item from what checkout orders and reserves", async () => {
        test.setTimeout(60000);
        const cartId = await newCart();
        expect((await addItem(cartId, "MUG-1", 2)).status).toBe(201);
        expect((await addItem(cartId, "TEE-1", 1)).status).toBe(201);
        const patched = await patchItem(cartId, "TEE-1", JSON.stringify({ qty: 0 }));
        expect(patched.status).toBe(200);
        expect(patched.body.items).toEqual([{ sku: "MUG-1", qty: 2 }]);

        const mugBefore = await stock("MUG-1");
        const teeBefore = await stock("TEE-1");
        const r = await checkout(cartId);
        const mugAfter = await stock("MUG-1");
        const teeAfter = await stock("TEE-1");

        expect(r.status).toBe(201);
        expect(r.body.items).toEqual([{ sku: "MUG-1", qty: 2 }]);
        expect(r.body.subtotal).toBe(2400);
        expect(r.body.total).toBe(2400);
        expect(mugBefore - mugAfter).toBe(2);
        expect(teeAfter).toBe(teeBefore);
    });

    test("checkout of a cart emptied by PATCH qty 0 is refused like that of a new empty cart", async () => {
        test.setTimeout(60000);
        const emptied = await newCart();
        expect((await addItem(emptied, "MUG-1", 1)).status).toBe(201);
        const patched = await patchItem(emptied, "MUG-1", JSON.stringify({ qty: 0 }));
        expect(patched.status).toBe(200);
        expect(patched.body.items).toEqual([]);

        const fresh = await newCart();
        const before = await stock("MUG-1");
        const orderId = await nextOrderId();

        const r = await checkout(emptied);
        const freshR = await checkout(fresh);
        const after = await stock("MUG-1");

        expect(r.status).toBe(400);
        expect(r.body).toEqual({ error: "cart is empty" });
        expect(freshR.status).toBe(400);
        expect(r.body).toEqual(freshR.body);
        expect((await send("GET", `/api/orders/${orderId}`)).status).toBe(404);
        expect(after).toBe(before);
    });

    test("PATCH to exactly 10 is accepted and checkout orders and reserves 10", async () => {
        test.setTimeout(60000);
        const cartId = await newCart();
        expect((await addItem(cartId, "TEE-1", 1)).status).toBe(201);
        const patched = await patchItem(cartId, "TEE-1", JSON.stringify({ qty: 10 }));
        expect(patched.status).toBe(200);
        expect(patched.body.items).toEqual([{ sku: "TEE-1", qty: 10 }]);

        const before = await stock("TEE-1");
        const r = await checkout(cartId);
        const after = await stock("TEE-1");

        expect(r.status).toBe(201);
        expect(r.body.items).toEqual([{ sku: "TEE-1", qty: 10 }]);
        expect(r.body.subtotal).toBe(25000);
        expect(r.body.total).toBe(25000);
        expect(before - after).toBe(10);
    });

    test("PATCH to 11 is refused and checkout orders the previous quantity", async () => {
        test.setTimeout(60000);
        const cartId = await newCart();
        expect((await addItem(cartId, "MUG-1", 2)).status).toBe(201);
        const patched = await patchItem(cartId, "MUG-1", JSON.stringify({ qty: 11 }));
        expect(patched.status).toBe(400);
        expect(patched.body).toEqual({ error: MAX_ERROR });
        expect((await cartItems(cartId)).body.items).toEqual([{ sku: "MUG-1", qty: 2 }]);

        const before = await stock("MUG-1");
        const r = await checkout(cartId);
        const after = await stock("MUG-1");

        expect(r.status).toBe(201);
        expect(r.body.items).toEqual([{ sku: "MUG-1", qty: 2 }]);
        expect(r.body.subtotal).toBe(2400);
        expect(before - after).toBe(2);
    });

    test("adding past 10 with POST is refused and adding up to exactly 10 is accepted", async () => {
        test.setTimeout(60000);
        const cartId = await newCart();
        expect((await addItem(cartId, "MUG-1", 8)).status).toBe(201);

        const over = await addItem(cartId, "MUG-1", 3);
        expect(over.status).toBe(400);
        expect(over.body).toEqual({ error: MAX_ERROR });
        expect((await cartItems(cartId)).body.items).toEqual([{ sku: "MUG-1", qty: 8 }]);

        const upTo = await addItem(cartId, "MUG-1", 2);
        expect(upTo.status).toBe(201);
        expect(upTo.body.items).toEqual([{ sku: "MUG-1", qty: 10 }]);

        const before = await stock("MUG-1");
        const r = await checkout(cartId);
        const after = await stock("MUG-1");

        expect(r.status).toBe(201);
        expect(r.body.items).toEqual([{ sku: "MUG-1", qty: 10 }]);
        expect(r.body.subtotal).toBe(12000);
        expect(before - after).toBe(10);
    });

    test("PATCH with an invalid quantity is refused each time and checkout orders the previous quantity", async () => {
        test.setTimeout(60000);
        const cartId = await newCart();
        expect((await addItem(cartId, "MUG-1", 2)).status).toBe(201);

        for (const body of ['{"qty":-1}', '{"qty":2.5}', '{"qty":"abc"}', '{"qty":null}', '{"qty":""}', '{"qty":false}']) {
            const patched = await patchItem(cartId, "MUG-1", body);
            expect(patched.status, `PATCH ${body}`).toBe(400);
            expect(patched.body, `PATCH ${body}`).toEqual({ error: QTY_ERROR });
            expect((await cartItems(cartId)).body.items, `cart after PATCH ${body}`).toEqual([{ sku: "MUG-1", qty: 2 }]);
        }

        const before = await stock("MUG-1");
        const r = await checkout(cartId);
        const after = await stock("MUG-1");

        expect(r.status).toBe(201);
        expect(r.body.items).toEqual([{ sku: "MUG-1", qty: 2 }]);
        expect(r.body.subtotal).toBe(2400);
        expect(before - after).toBe(2);
    });

    // Each of these bodies is refused by a fixed app; the line is read back rather than checked out, so the
    // file stays inside MUG-1 stock (the test above checks out after the same kind of refusal).
    for (const [label, body] of [
        ["null", '{"qty": null}'],
        ["an empty string", '{"qty": ""}'],
        ["false", '{"qty": false}'],
        ["a blank string", '{"qty": "  "}'],
        ["an empty array", '{"qty": []}'],
    ]) {
        test(`PATCH with qty ${label} is refused and keeps the line for checkout`, async () => {
            test.setTimeout(60000);
            const cartId = await newCart();
            expect((await addItem(cartId, "MUG-1", 2)).status).toBe(201);

            const patched = await patchItem(cartId, "MUG-1", body);
            expect(patched.status).toBe(400);
            expect(patched.body).toEqual({ error: QTY_ERROR });

            const read = await cartItems(cartId);
            expect(read.body.items).toEqual([{ sku: "MUG-1", qty: 2 }]);
            expect(read.body.subtotal).toBe(2400);
            expect(read.body.total).toBe(2400);
        });
    }
});
