// Cart items priced from the product list the API loads from the inventory service at start.
// Started from a Skyramp integration draft (POST /api/carts, POST items, DELETE item, GET cart).
import { test } from "@skyramp/skyramp";
import assert from "assert";
import { addItem, api, getCart, inventoryProducts, newCart } from "../support/shop-api";

test.describe("cart items priced from the inventory product list", () => {
  test("a known sku is priced at the inventory price and the cart reads back the same totals", async () => {
    const products = await inventoryProducts();
    assert.strictEqual(products["TEE-1"].price, 2500);
    assert.strictEqual(products["MUG-1"].price, 1200);
    const id = await newCart();

    const tee = await addItem(id, { sku: "TEE-1", qty: 2 });
    assert.strictEqual(tee.status, 201);
    assert.strictEqual(tee.body.subtotal, products["TEE-1"].price * 2);
    assert.strictEqual(tee.body.subtotal, 5000);
    assert.strictEqual(tee.body.discount, 0);
    assert.strictEqual(tee.body.total, 5000);

    const mug = await addItem(id, { sku: "MUG-1", qty: 1 });
    assert.strictEqual(mug.status, 201);
    assert.strictEqual(mug.body.subtotal, products["TEE-1"].price * 2 + products["MUG-1"].price);
    assert.strictEqual(mug.body.subtotal, 6200);
    assert.strictEqual(mug.body.total, 6200);

    const read = await getCart(id);
    assert.strictEqual(read.status, 200);
    assert.strictEqual(read.body.subtotal, 6200);
    assert.strictEqual(read.body.discount, 0);
    assert.strictEqual(read.body.total, 6200);
  });

  test("a numeric-string qty is counted as a number", async () => {
    const id = await newCart();
    assert.strictEqual((await addItem(id, { sku: "TEE-1", qty: 2 })).status, 201);
    const mug = await addItem(id, { sku: "MUG-1", qty: "2" });
    assert.strictEqual(mug.status, 201);
    assert.strictEqual(mug.body.subtotal, 7400);
    assert.strictEqual(mug.body.total, 7400);
  });

  test("every product the inventory lists can be added to a cart, with its inventory name", async () => {
    const products = await inventoryProducts();
    assert.deepStrictEqual(Object.keys(products).sort(), ["CAP-1", "MUG-1", "TEE-1"]);
    for (const sku of Object.keys(products)) {
      const fresh = await newCart();
      const r = await addItem(fresh, { sku, qty: 1 });
      assert.strictEqual(r.status, 201, `add ${sku} to a fresh cart`);
      assert.deepStrictEqual(r.body.items, [{ sku, name: products[sku].name, qty: 1 }]);
    }

    const id = await newCart();
    for (const sku of Object.keys(products)) {
      assert.strictEqual((await addItem(id, { sku, qty: 1 })).status, 201);
    }
    const read = await getCart(id);
    assert.strictEqual(read.body.items.length, 3);
    for (const line of read.body.items) assert.strictEqual(line.name, products[line.sku].name);
    assert.deepStrictEqual(
      read.body.items.map((l: any) => l.name).sort(),
      ["Cap", "Mug", "T-shirt"],
    );
    assert.strictEqual(read.body.subtotal, 5500);
  });

  test("a cart line carries the inventory name and adding the sku again sums its qty on one line", async () => {
    const products = await inventoryProducts();
    assert.strictEqual(products["MUG-1"].name, "Mug");
    const id = await newCart();
    const first = await addItem(id, { sku: "MUG-1", qty: 1 });
    assert.strictEqual(first.status, 201);
    assert.deepStrictEqual(first.body.items, [{ sku: "MUG-1", name: products["MUG-1"].name, qty: 1 }]);
    const second = await addItem(id, { sku: "MUG-1", qty: 2 });
    assert.strictEqual(second.status, 201);
    assert.deepStrictEqual(second.body.items, [{ sku: "MUG-1", name: "Mug", qty: 3 }]);
    assert.deepStrictEqual((await getCart(id)).body.items, [{ sku: "MUG-1", name: "Mug", qty: 3 }]);
  });

  test("a sku the inventory does not list is refused and the cart keeps no item", async () => {
    const id = await newCart();
    for (const item of [{ sku: "NOPE-1", qty: 1 }, { sku: "mug-1", qty: 1 }, { qty: 1 }, { sku: "", qty: 1 }]) {
      const r = await addItem(id, item);
      assert.strictEqual(r.status, 404, `add ${JSON.stringify(item)}`);
      assert.deepStrictEqual(r.body, { error: "unknown sku" });
    }
    const read = await getCart(id);
    assert.deepStrictEqual(read.body.items, []);
    assert.strictEqual(read.body.subtotal, 0);
  });

  test("a qty that is not a positive integer is refused and the cart is unchanged", async () => {
    const id = await newCart();
    assert.strictEqual((await addItem(id, { sku: "MUG-1", qty: 1 })).status, 201);
    for (const item of [{ sku: "MUG-1", qty: 0 }, { sku: "MUG-1", qty: -1 }, { sku: "MUG-1", qty: 1.5 }, { sku: "MUG-1" }]) {
      const r = await addItem(id, item);
      assert.strictEqual(r.status, 400, `add ${JSON.stringify(item)}`);
      assert.deepStrictEqual(r.body, { error: "qty must be a positive integer" });
    }
    const read = await getCart(id);
    assert.deepStrictEqual(read.body.items, [{ sku: "MUG-1", name: "Mug", qty: 1 }]);
    assert.strictEqual(read.body.subtotal, 1200);
  });

  test("adding to a cart that does not exist answers 404", async () => {
    const r = await addItem("999999", { sku: "MUG-1", qty: 1 });
    assert.strictEqual(r.status, 404);
    assert.deepStrictEqual(r.body, { error: "cart not found" });
  });

  test("removing an item updates the totals and removing it again answers 404", async () => {
    const id = await newCart();
    assert.strictEqual((await addItem(id, { sku: "MUG-1", qty: 2 })).status, 201);
    assert.strictEqual((await addItem(id, { sku: "TEE-1", qty: 1 })).status, 201);
    const del = await api("DELETE", "/api/carts/{cart_id}/items/{sku}", undefined, { cart_id: id, sku: "MUG-1" });
    assert.strictEqual(del.status, 200);
    assert.deepStrictEqual(del.body.items, [{ sku: "TEE-1", name: "T-shirt", qty: 1 }]);
    assert.strictEqual(del.body.subtotal, 2500);
    assert.strictEqual(del.body.total, 2500);
    const again = await api("DELETE", "/api/carts/{cart_id}/items/{sku}", undefined, { cart_id: id, sku: "MUG-1" });
    assert.strictEqual(again.status, 404);
    assert.deepStrictEqual(again.body, { error: "item not in cart" });
    assert.strictEqual((await getCart(id)).body.subtotal, 2500);
  });
});
