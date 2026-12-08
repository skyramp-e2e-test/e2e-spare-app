// The inventory service's product list (GET /products) and the stock routes that know its skus.
import { test, SkyrampClient } from "@skyramp/skyramp";
import assert from "assert";
import { INVENTORY_URL, jsonBody, statusOf } from "../support/shop-api";

test.describe("inventory product list", () => {
  test("GET /products lists MUG-1, TEE-1 and CAP-1 with a name and a price in cents", async () => {
    const client = new SkyrampClient();
    const response = await client.sendRequest({ url: INVENTORY_URL, path: "/products", method: "GET" });
    assert.strictEqual(statusOf(response), 200, "status code");
    const { products } = jsonBody(response);
    assert.deepStrictEqual(Object.keys(products).sort(), ["CAP-1", "MUG-1", "TEE-1"]);
    for (const [sku, product] of Object.entries(products) as [string, { name: unknown; price: unknown }][]) {
      assert.strictEqual(typeof product.name, "string", `${sku} name`);
      assert.notStrictEqual(product.name, "", `${sku} name`);
      assert.ok(Number.isInteger(product.price), `${sku} price is an integer, got ${product.price}`);
    }
  });

  test("every sku GET /products offers is known to GET /stock/:sku", async () => {
    const client = new SkyrampClient();
    const { products } = jsonBody(await client.sendRequest({ url: INVENTORY_URL, path: "/products", method: "GET" }));
    const skus = Object.keys(products);
    assert.strictEqual(skus.length, 3);
    for (const sku of skus) {
      const response = await client.sendRequest({ url: INVENTORY_URL, path: "/stock/{sku}", method: "GET", pathParams: { sku } });
      assert.strictEqual(statusOf(response), 200, `${sku}: status code`);
      const body = jsonBody(response);
      assert.strictEqual(body.sku, sku);
      assert.ok(Number.isInteger(body.available), `${sku} available is an integer, got ${body.available}`);
    }
  });
});
