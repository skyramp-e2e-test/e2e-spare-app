// Inventory service: the product list it now serves at GET /products, and its stock routes beside it.
// Started from a Skyramp contract draft for GET /products.
import { test, SkyrampClient, checkSchema } from "@skyramp/skyramp";
import assert from "assert";
import { INVENTORY_URL, send } from "../support/shop-api";

test("GET /products answers every product with its name and price in cents", async () => {
    const client = new SkyrampClient();
    const expectedProductsGetResponseBody = `{
        "products": {
            "CAP-1": { "name": "Cap", "price": 1800 },
            "MUG-1": { "name": "Mug", "price": 1200 },
            "TEE-1": { "name": "T-shirt", "price": 2500 }
        }
    }`;

    const productsGetResponse = await client.sendRequest({ url: INVENTORY_URL, path: "/products", method: "GET", headers: {} });

    assert.strictEqual(productsGetResponse.statusCode, 200, "status code");
    assert.ok(checkSchema(productsGetResponse, expectedProductsGetResponseBody), "schema should match");
    assert.deepStrictEqual(JSON.parse(productsGetResponse.responseBody as string), {
        products: {
            "MUG-1": { name: "Mug", price: 1200 },
            "TEE-1": { name: "T-shirt", price: 2500 },
            "CAP-1": { name: "Cap", price: 1800 },
        },
    });
});

test("stock routes answer as before beside GET /products", async () => {
    const client = new SkyrampClient();

    const tee = await send(client, INVENTORY_URL, "GET", "/stock/TEE-1");
    assert.strictEqual(tee.status, 200);
    assert.deepStrictEqual(Object.keys(tee.body).sort(), ["available", "sku"]);
    assert.strictEqual(tee.body.sku, "TEE-1");
    assert.ok(Number.isInteger(tee.body.available) && tee.body.available >= 0, `available is a count: ${tee.body.available}`);

    const unknown = await send(client, INVENTORY_URL, "GET", "/stock/NOPE-1");
    assert.strictEqual(unknown.status, 404);
    assert.deepStrictEqual(unknown.body, { error: "unknown sku" });

    // CAP-1 is stocked at 0 by the service's own data, so any reservation is refused.
    const reserve = await send(client, INVENTORY_URL, "POST", "/stock/CAP-1/reserve", { qty: 1 });
    assert.strictEqual(reserve.status, 409);
    assert.strictEqual(reserve.body.error, "not enough stock");
    assert.strictEqual(reserve.body.available, 0);
});
