// Shop API carts priced and validated from the product list the API loads from inventory at start.
// Started from a Skyramp integration draft (create cart, add MUG-1 x2, add TEE-1 x1, read the cart).
// Carts live in the API's memory and the API has no route that deletes one, so nothing is cleaned up.
import { test, SkyrampClient, getResponseValue } from "@skyramp/skyramp";
import assert from "assert";
import { API_URL, addItem, inventoryProducts, newCart, send } from "../support/shop-api";

test("cart is priced at the inventory price times qty", async () => {
    test.setTimeout(60000);
    const client = new SkyrampClient();
    const products = await inventoryProducts(client);
    assert.strictEqual(products["MUG-1"].price, 1200);
    assert.strictEqual(products["TEE-1"].price, 2500);

    const cartsPostResponse = await client.sendRequest({ url: API_URL, path: "/api/carts", method: "POST", body: `{}` });
    assert.strictEqual(cartsPostResponse.statusCode, 201, "status code");
    const cartId = getResponseValue(cartsPostResponse, "id");

    const itemsPostResponse = await client.sendRequest({
        url: API_URL,
        path: "/api/carts/{carts}/items",
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: `{ "qty": 2, "sku": "MUG-1" }`,
        pathParams: { carts: cartId },
    });
    assert.strictEqual(itemsPostResponse.statusCode, 201, "status code");
    const afterMug = JSON.parse(itemsPostResponse.responseBody as string);
    assert.strictEqual(afterMug.subtotal, 2 * products["MUG-1"].price);
    assert.strictEqual(afterMug.subtotal, 2400);
    assert.strictEqual(afterMug.total, 2400);

    const itemsPost1Response = await client.sendRequest({
        url: API_URL,
        path: "/api/carts/{carts}/items",
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: `{ "qty": 1, "sku": "TEE-1" }`,
        pathParams: { carts: cartId },
    });
    assert.strictEqual(itemsPost1Response.statusCode, 201, "status code");
    const afterTee = JSON.parse(itemsPost1Response.responseBody as string);
    assert.strictEqual(afterTee.subtotal, 2 * products["MUG-1"].price + products["TEE-1"].price);
    assert.strictEqual(afterTee.subtotal, 4900);
    assert.strictEqual(afterTee.discount, 0);
    assert.strictEqual(afterTee.total, 4900);

    const cartsCartsGetResponse = await client.sendRequest({ url: API_URL, path: "/api/carts/{carts}", method: "GET", pathParams: { carts: cartId } });
    assert.strictEqual(cartsCartsGetResponse.statusCode, 200, "status code");
    const read = JSON.parse(cartsCartsGetResponse.responseBody as string);
    assert.strictEqual(read.subtotal, 4900);
    assert.strictEqual(read.discount, 0);
    assert.strictEqual(read.total, 4900);
    assert.deepStrictEqual(read.items, [
        { sku: "MUG-1", name: "Mug", qty: 2 },
        { sku: "TEE-1", name: "T-shirt", qty: 1 },
    ]);
});

test("every product inventory lists is priced and named from its list", async () => {
    const client = new SkyrampClient();
    const products = await inventoryProducts(client);
    const cartId = await newCart(client);

    assert.strictEqual((await addItem(client, cartId, { sku: "MUG-1", qty: 1 })).status, 201);
    assert.strictEqual((await addItem(client, cartId, { sku: "TEE-1", qty: 2 })).status, 201);
    const last = await addItem(client, cartId, { sku: "CAP-1", qty: 3 });
    assert.strictEqual(last.status, 201);

    const expected = products["MUG-1"].price * 1 + products["TEE-1"].price * 2 + products["CAP-1"].price * 3;
    assert.strictEqual(last.body.subtotal, expected);
    assert.strictEqual(last.body.subtotal, 11600);
    assert.strictEqual(last.body.total, 11600);
    assert.deepStrictEqual(last.body.items, [
        { sku: "MUG-1", name: "Mug", qty: 1 },
        { sku: "TEE-1", name: "T-shirt", qty: 2 },
        { sku: "CAP-1", name: "Cap", qty: 3 },
    ]);
});

test("each SKU inventory lists is accepted and one it does not list is refused", async () => {
    const client = new SkyrampClient();
    const products = await inventoryProducts(client);
    assert.deepStrictEqual(Object.keys(products).sort(), ["CAP-1", "MUG-1", "TEE-1"]);

    for (const sku of Object.keys(products)) {
        const cartId = await newCart(client);
        const r = await addItem(client, cartId, { sku, qty: 1 });
        assert.strictEqual(r.status, 201, `${sku} accepted`);
        assert.deepStrictEqual(r.body.items, [{ sku, name: products[sku].name, qty: 1 }]);
    }

    const cartId = await newCart(client);
    assert.strictEqual((await addItem(client, cartId, { sku: "MUG-1", qty: 1 })).status, 201);
    const refused = await addItem(client, cartId, { sku: "NOPE-1", qty: 1 });
    assert.strictEqual(refused.status, 404);
    assert.deepStrictEqual(refused.body, { error: "unknown sku" });
    const read = await send(client, API_URL, "GET", `/api/carts/${cartId}`);
    assert.deepStrictEqual(read.body.items, [{ sku: "MUG-1", name: "Mug", qty: 1 }]);
    assert.strictEqual(read.body.subtotal, 1200);
});

test("unlisted SKU spellings and a missing SKU are refused", async () => {
    const client = new SkyrampClient();
    const cartId = await newCart(client);
    for (const body of [{ sku: "mug-1", qty: 1 }, { sku: "", qty: 1 }, { qty: 1 }]) {
        const r = await addItem(client, cartId, body);
        assert.strictEqual(r.status, 404, JSON.stringify(body));
        assert.deepStrictEqual(r.body, { error: "unknown sku" });
    }
    const read = await send(client, API_URL, "GET", `/api/carts/${cartId}`);
    assert.deepStrictEqual(read.body.items, []);
    assert.strictEqual(read.body.subtotal, 0);
});

test("adding to a cart that does not exist answers 404", async () => {
    const client = new SkyrampClient();
    const r = await addItem(client, "999999", { sku: "MUG-1", qty: 1 });
    assert.strictEqual(r.status, 404);
    assert.deepStrictEqual(r.body, { error: "cart not found" });
});

test("a line carries the inventory name and the same SKU merges into it", async () => {
    const client = new SkyrampClient();
    const products = await inventoryProducts(client);
    assert.strictEqual(products["MUG-1"].name, "Mug");
    const cartId = await newCart(client);

    const first = await addItem(client, cartId, { sku: "MUG-1", qty: 2 });
    assert.strictEqual(first.status, 201);
    assert.deepStrictEqual(first.body.items, [{ sku: "MUG-1", name: products["MUG-1"].name, qty: 2 }]);

    const again = await addItem(client, cartId, { sku: "MUG-1", qty: 1 });
    assert.strictEqual(again.status, 201);
    assert.deepStrictEqual(again.body.items, [{ sku: "MUG-1", name: "Mug", qty: 3 }]);
    assert.strictEqual(again.body.subtotal, 3600);
    assert.strictEqual(again.body.total, 3600);
});

test("only a whole positive qty changes the cart", async () => {
    const client = new SkyrampClient();
    const cartId = await newCart(client);

    const ok = await addItem(client, cartId, { sku: "MUG-1", qty: "2" });
    assert.strictEqual(ok.status, 201);
    assert.strictEqual(ok.body.subtotal, 2400);

    for (const qty of [0, 1.5, -1]) {
        const r = await addItem(client, cartId, { sku: "MUG-1", qty });
        assert.strictEqual(r.status, 400, `qty ${qty}`);
        assert.deepStrictEqual(r.body, { error: "qty must be a positive integer" });
    }

    const read = await send(client, API_URL, "GET", `/api/carts/${cartId}`);
    assert.strictEqual(read.status, 200);
    assert.deepStrictEqual(read.body.items, [{ sku: "MUG-1", name: "Mug", qty: 2 }]);
    assert.strictEqual(read.body.subtotal, 2400);
    assert.strictEqual(read.body.total, 2400);
});
