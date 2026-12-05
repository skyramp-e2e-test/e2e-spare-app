// The inventory service's product list at GET /products, the list the API loads at start.
import { test } from "@skyramp/skyramp";
import assert from "assert";
import { inventory } from "../support/shop-api";

const EXPECTED = {
  "MUG-1": { name: "Mug", price: 1200 },
  "TEE-1": { name: "T-shirt", price: 2500 },
  "CAP-1": { name: "Cap", price: 1800 },
};

test.describe("inventory product list", () => {
  test("GET /products answers every product with its name and price in whole cents", async () => {
    const r = await inventory("GET", "/products");
    assert.strictEqual(r.status, 200);
    assert.deepStrictEqual(r.body, { products: EXPECTED });
    for (const p of Object.values(r.body.products) as { price: number }[]) {
      assert.ok(Number.isInteger(p.price), `price ${p.price} is a whole number of cents`);
    }
  });

  test("the product list names the same skus the inventory holds stock for", async () => {
    const r = await inventory("GET", "/products");
    assert.deepStrictEqual(Object.keys(r.body.products).sort(), ["CAP-1", "MUG-1", "TEE-1"]);
    for (const sku of Object.keys(r.body.products)) {
      const s = await inventory("GET", "/stock/{sku}", undefined, { sku });
      assert.strictEqual(s.status, 200, `GET /stock/${sku}`);
      assert.strictEqual(s.body.sku, sku);
    }
  });

  test("the product list does not change when stock is reserved", async () => {
    const before = await inventory("GET", "/products");
    assert.strictEqual(before.status, 200);
    const reserve = await inventory("POST", "/stock/{sku}/reserve", { qty: 1 }, { sku: "TEE-1" });
    assert.strictEqual(reserve.status, 200);
    const after = await inventory("GET", "/products");
    assert.strictEqual(after.status, 200);
    assert.deepStrictEqual(after.body, before.body);
    assert.deepStrictEqual(after.body, { products: EXPECTED });
  });
});
