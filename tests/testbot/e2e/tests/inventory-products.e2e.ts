// The inventory service's product list (GET /products), which the API loads at start.
// Started from a Skyramp contract draft for GET /products.
const { test, SkyrampClient, checkSchema, getBaseUrl, getResponseValue } = require("@skyramp/skyramp");
const assert = require("assert");

const URL = getBaseUrl("SKYRAMP_TEST_SERVICE_URL_INVENTORY", "http://localhost:4000");

test("inventory lists every stocked product with its name and price in cents", async () => {
  const client = new SkyrampClient();

  const expectedProductsGetResponseBody = `{
    "products": {
      "CAP-1": { "name": "Cap", "price": 1800 },
      "MUG-1": { "name": "Mug", "price": 1200 },
      "TEE-1": { "name": "T-shirt", "price": 2500 }
    }
  }`;

  const productsGetResponse = await client.sendRequest({
    url: URL,
    path: "/products",
    method: "GET",
  });

  assert.strictEqual(productsGetResponse.statusCode, 200, "status code");
  assert.ok(checkSchema(productsGetResponse, expectedProductsGetResponseBody), "schema should match");
  assert.deepStrictEqual(JSON.parse(productsGetResponse.responseBody), JSON.parse(expectedProductsGetResponseBody));
  for (const sku of ["MUG-1", "TEE-1", "CAP-1"]) {
    assert.ok(Number.isInteger(getResponseValue(productsGetResponse, `products.${sku}.price`)), `${sku} price is an integer`);
    const stock = await client.sendRequest({ url: URL, path: "/stock/{sku}", method: "GET", pathParams: { sku } });
    assert.strictEqual(stock.statusCode, 200, `GET /stock/${sku}`);
  }
});
