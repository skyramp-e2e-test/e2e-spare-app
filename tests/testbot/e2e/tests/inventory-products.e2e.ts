// From a Skyramp contract draft (GET /products on the inventory service), strengthened to the plan's expected outcome.
import assert from "assert";
import { test, SkyrampClient, getResponseValue } from "@skyramp/skyramp";
import { INVENTORY_URL, inventory } from "../shop-api";

// contract test for /products GET
test("inventory GET /products lists every product with its name and price in cents", async () => {
  const client = new SkyrampClient();
  const headers: Record<string, string> = {};

  const productsGetResponse = await client.sendRequest({
    url: INVENTORY_URL,
    path: "/products",
    method: "GET",
    headers: headers,
  });

  assert.strictEqual(productsGetResponse.statusCode, 200, "status code");
  const products = JSON.parse(productsGetResponse.responseBody).products;
  assert.strictEqual(typeof products, "object");
  assert.notStrictEqual(products, null);
  assert.ok(Object.keys(products).length > 0, "at least one product");

  // The prices carts had before the list moved to inventory.
  assert.deepStrictEqual(getResponseValue(productsGetResponse, "products.MUG-1"), { name: "Mug", price: 1200 });
  assert.deepStrictEqual(getResponseValue(productsGetResponse, "products.TEE-1"), { name: "T-shirt", price: 2500 });
  assert.deepStrictEqual(getResponseValue(productsGetResponse, "products.CAP-1"), { name: "Cap", price: 1800 });

  for (const [sku, p] of Object.entries<any>(products)) {
    assert.strictEqual(typeof p.name, "string", `${sku} name`);
    assert.ok(Number.isInteger(p.price) && p.price >= 0, `${sku} price is integer cents: ${p.price}`);
    // Every listed product is also stocked, so checkout can reserve it.
    const stock = await inventory("GET", "/stock/{sku}", undefined, { sku });
    assert.strictEqual(stock.status, 200, `GET /stock/${sku}`);
    assert.strictEqual(stock.body.sku, sku);
  }
});
