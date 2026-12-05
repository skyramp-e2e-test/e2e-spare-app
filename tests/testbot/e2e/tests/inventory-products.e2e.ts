// Inventory service product list (GET /products), which the shop API loads its prices from at start.
import { test, SkyrampClient, checkSchema, getResponseValue } from "@skyramp/skyramp";
import assert from "assert";
import { INVENTORY_URL, bodyOf } from "../shop-api";

// contract test for /products GET
test("inventory lists every product with its name and price in cents", async () => {
  // Invocation of Skyramp Client
  const client = new SkyrampClient();
  // Expected Response Body
  const expectedProductsGetResponseBody = `{
    "products": {
      "CAP-1": { "name": "Cap", "price": 1800 },
      "MUG-1": { "name": "Mug", "price": 1200 },
      "TEE-1": { "name": "T-shirt", "price": 2500 }
    }
  }`;

  // Execute Request
  const productsGetResponse = await client.sendRequest({
    url: INVENTORY_URL,
    path: "/products",
    method: "GET",
  });

  assert.strictEqual(productsGetResponse.statusCode, 200, "status code");
  assert.ok(checkSchema(productsGetResponse, expectedProductsGetResponseBody), "schema should match");
  assert.strictEqual(getResponseValue(productsGetResponse, "products.MUG-1.price"), 1200);
  assert.deepStrictEqual(bodyOf(productsGetResponse), {
    products: {
      "MUG-1": { name: "Mug", price: 1200 },
      "TEE-1": { name: "T-shirt", price: 2500 },
      "CAP-1": { name: "Cap", price: 1800 },
    },
  });
});

test("every listed product has a stock record", async () => {
  const client = new SkyrampClient();
  const productsGetResponse = await client.sendRequest({ url: INVENTORY_URL, path: "/products", method: "GET" });
  assert.strictEqual(productsGetResponse.statusCode, 200, "status code");
  const skus = Object.keys(bodyOf(productsGetResponse).products);
  assert.deepStrictEqual(skus.sort(), ["CAP-1", "MUG-1", "TEE-1"]);
  for (const sku of skus) {
    const stockGetResponse = await client.sendRequest({
      url: INVENTORY_URL,
      path: "/stock/{sku}",
      method: "GET",
      pathParams: { sku },
    });
    assert.strictEqual(stockGetResponse.statusCode, 200, `GET /stock/${sku} status code`);
    assert.strictEqual(bodyOf(stockGetResponse).sku, sku);
    assert.strictEqual(typeof bodyOf(stockGetResponse).available, "number");
  }
  const capStock = await client.sendRequest({ url: INVENTORY_URL, path: "/stock/CAP-1", method: "GET" });
  assert.strictEqual(bodyOf(capStock).available, 0);
});
