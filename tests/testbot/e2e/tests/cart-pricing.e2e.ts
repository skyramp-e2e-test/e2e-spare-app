// From a Skyramp integration draft (cart, items, promo, remove item, read back), strengthened to the plan's cases.
// Carts have no delete route in the API and live in memory: the carts these tests make stay until the API restarts.
import assert from "assert";
import { test } from "@skyramp/skyramp";
import { api, inventoryProducts, newCart } from "../shop-api";

const PROMO_TAKEN = "a promo code is already applied to this cart";

test.describe("cart pricing with the price list loaded from inventory", () => {
  test.setTimeout(60000);

  test("prices each product from the inventory price list", async () => {
    const products = await inventoryProducts();
    assert.ok(Object.keys(products).length >= 3, "inventory lists the products");
    for (const [sku, p] of Object.entries(products)) {
      for (const qty of [1, 3]) {
        const id = await newCart();
        const add = await api("POST", "/api/carts/{id}/items", { sku, qty }, { id });
        assert.strictEqual(add.status, 201, `${sku} x${qty}`);
        assert.strictEqual(add.body.subtotal, p.price * qty, `${sku} x${qty} subtotal`);
        assert.strictEqual(add.body.discount, 0);
        assert.strictEqual(add.body.total, p.price * qty);
        const read = await api("GET", "/api/carts/{id}", undefined, { id });
        assert.strictEqual(read.status, 200);
        assert.strictEqual(read.body.subtotal, p.price * qty, `${sku} x${qty} read back`);
        assert.strictEqual(read.body.total, p.price * qty);
      }
    }

    // TEE-1 x3 read back.
    const tee = await newCart();
    assert.strictEqual((await api("POST", "/api/carts/{id}/items", { sku: "TEE-1", qty: 3 }, { id: tee })).status, 201);
    const teeRead = await api("GET", "/api/carts/{id}", undefined, { id: tee });
    assert.strictEqual(teeRead.body.subtotal, 7500);
    assert.strictEqual(teeRead.body.discount, 0);
    assert.strictEqual(teeRead.body.total, 7500);
    assert.strictEqual(teeRead.body.items[0].name, "T-shirt");

    // Mixed cart: 2 MUG-1 + 1 CAP-1.
    const mixed = await newCart();
    assert.strictEqual((await api("POST", "/api/carts/{id}/items", { sku: "MUG-1", qty: 2 }, { id: mixed })).status, 201);
    const mixedAdd = await api("POST", "/api/carts/{id}/items", { sku: "CAP-1", qty: 1 }, { id: mixed });
    assert.strictEqual(mixedAdd.status, 201);
    assert.strictEqual(mixedAdd.body.subtotal, 4200);
    assert.strictEqual(mixedAdd.body.total, 4200);

    // qty sent as a string is converted.
    const str = await newCart();
    const strAdd = await api("POST", "/api/carts/{id}/items", { sku: "MUG-1", qty: "2" }, { id: str });
    assert.strictEqual(strAdd.status, 201);
    assert.strictEqual(strAdd.body.subtotal, 2400);
  });

  test("names each cart line after the inventory product", async () => {
    const products = await inventoryProducts();
    assert.strictEqual(products["MUG-1"].name, "Mug");
    assert.strictEqual(products["TEE-1"].name, "T-shirt");
    assert.strictEqual(products["CAP-1"].name, "Cap");
    for (const [sku, p] of Object.entries(products)) {
      const id = await newCart();
      const add = await api("POST", "/api/carts/{id}/items", { sku, qty: 1 }, { id });
      assert.strictEqual(add.status, 201);
      assert.deepStrictEqual(add.body.items, [{ sku, name: p.name, qty: 1 }]);
      const read = await api("GET", "/api/carts/{id}", undefined, { id });
      assert.deepStrictEqual(read.body.items, [{ sku, name: p.name, qty: 1 }]);
    }

    const id = await newCart();
    assert.strictEqual((await api("POST", "/api/carts/{id}/items", { sku: "TEE-1", qty: 1 }, { id })).status, 201);
    const again = await api("POST", "/api/carts/{id}/items", { sku: "TEE-1", qty: 2 }, { id });
    assert.strictEqual(again.status, 201);
    assert.deepStrictEqual(again.body.items, [{ sku: "TEE-1", name: "T-shirt", qty: 3 }]);
    assert.strictEqual(again.body.subtotal, 7500);
    const read = await api("GET", "/api/carts/{id}", undefined, { id });
    assert.deepStrictEqual(read.body.items, [{ sku: "TEE-1", name: "T-shirt", qty: 3 }]);
    assert.strictEqual(read.body.subtotal, 7500);
  });

  test("refuses a SKU missing from the inventory list and a bad quantity", async () => {
    for (const sku of ["NOPE-1", "mug-1", "", null]) {
      const id = await newCart();
      const add = await api("POST", "/api/carts/{id}/items", { sku, qty: 1 }, { id });
      assert.strictEqual(add.status, 404, `sku ${JSON.stringify(sku)}`);
      assert.deepStrictEqual(add.body, { error: "unknown sku" });
      const read = await api("GET", "/api/carts/{id}", undefined, { id });
      assert.deepStrictEqual(read.body.items, []);
      assert.strictEqual(read.body.subtotal, 0);
    }
    for (const qty of [0, -1, 1.5, "x"]) {
      const id = await newCart();
      const add = await api("POST", "/api/carts/{id}/items", { sku: "MUG-1", qty }, { id });
      assert.strictEqual(add.status, 400, `qty ${JSON.stringify(qty)}`);
      assert.deepStrictEqual(add.body, { error: "qty must be a positive integer" });
      const read = await api("GET", "/api/carts/{id}", undefined, { id });
      assert.deepStrictEqual(read.body.items, []);
      assert.strictEqual(read.body.subtotal, 0);
    }
  });

  test("computes promo discounts on the loaded prices", async () => {
    const mug = await newCart();
    assert.strictEqual((await api("POST", "/api/carts/{id}/items", { sku: "MUG-1", qty: 2 }, { id: mug })).status, 201);
    const save = await api("POST", "/api/carts/{id}/promo", { code: "save10" }, { id: mug });
    assert.strictEqual(save.status, 200);
    assert.strictEqual(save.body.promo, "SAVE10");
    assert.strictEqual(save.body.subtotal, 2400);
    assert.strictEqual(save.body.discount, 240);
    assert.strictEqual(save.body.total, 2160);

    const cap = await newCart();
    assert.strictEqual((await api("POST", "/api/carts/{id}/items", { sku: "CAP-1", qty: 1 }, { id: cap })).status, 201);
    const five = await api("POST", "/api/carts/{id}/promo", { code: "FIVEOFF" }, { id: cap });
    assert.strictEqual(five.status, 200);
    assert.strictEqual(five.body.subtotal, 1800);
    assert.strictEqual(five.body.discount, 500);
    assert.strictEqual(five.body.total, 1300);
  });

  test("refuses a second promo code on a cart and keeps the first", async () => {
    const pairs: [string, string, string][] = [
      ["SAVE10", "SAVE10", "SAVE10"],
      ["SAVE10", "FIVEOFF", "SAVE10"],
      ["FIVEOFF", "save10", "FIVEOFF"],
      ["SAVE10", " save10 ", "SAVE10"],
    ];
    for (const [first, second, kept] of pairs) {
      const id = await newCart();
      const add = await api("POST", "/api/carts/{id}/items", { sku: "TEE-1", qty: 2 }, { id });
      assert.strictEqual(add.body.subtotal, 5000);
      const a = await api("POST", "/api/carts/{id}/promo", { code: first }, { id });
      assert.strictEqual(a.status, 200, `first ${first}`);
      const b = await api("POST", "/api/carts/{id}/promo", { code: second }, { id });
      assert.strictEqual(b.status, 409, `${first} then ${JSON.stringify(second)}`);
      assert.deepStrictEqual(b.body, { error: PROMO_TAKEN });
      const read = await api("GET", "/api/carts/{id}", undefined, { id });
      assert.strictEqual(read.body.promo, kept);
      assert.strictEqual(read.body.subtotal, 5000);
      assert.strictEqual(read.body.discount, 500);
      assert.strictEqual(read.body.total, 4500);
    }

    // An unknown code first does not block a valid one.
    const id = await newCart();
    assert.strictEqual((await api("POST", "/api/carts/{id}/items", { sku: "TEE-1", qty: 1 }, { id })).status, 201);
    const bogus = await api("POST", "/api/carts/{id}/promo", { code: "BOGUS" }, { id });
    assert.strictEqual(bogus.status, 404);
    const five = await api("POST", "/api/carts/{id}/promo", { code: "FIVEOFF" }, { id });
    assert.strictEqual(five.status, 200);
    assert.strictEqual(five.body.promo, "FIVEOFF");
    assert.strictEqual(five.body.total, 2000);
  });
});
