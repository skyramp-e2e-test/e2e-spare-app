// Checkout priced from the inventory price list; it reserves stock in the inventory service.
// Started from a Skyramp integration draft (POST /api/carts, POST items, POST /api/checkout, GET order).
import { test } from "@skyramp/skyramp";
import assert from "assert";
import { addItem, api, inventory, inventoryProducts, newCart } from "../support/shop-api";

const checkout = (cartId: string) => api("POST", "/api/checkout", { cartId });
const getOrder = (orderId: string) => api("GET", "/api/orders/{order_id}", undefined, { order_id: orderId });

test.describe("checkout", () => {
  test("the order is priced from the inventory price list, with promo, and reads back the same", async () => {
    const products = await inventoryProducts();
    const id = await newCart();
    assert.strictEqual((await addItem(id, { sku: "TEE-1", qty: 1 })).status, 201);
    assert.strictEqual((await addItem(id, { sku: "MUG-1", qty: 2 })).status, 201);
    assert.strictEqual((await api("POST", "/api/carts/{cart_id}/promo", { code: "SAVE10" }, { cart_id: id })).status, 200);

    const r = await checkout(id);
    assert.strictEqual(r.status, 201);
    const subtotal = products["TEE-1"].price + 2 * products["MUG-1"].price;
    assert.strictEqual(r.body.subtotal, subtotal);
    assert.strictEqual(r.body.subtotal, 4900);
    assert.strictEqual(r.body.discount, 490);
    assert.strictEqual(r.body.total, 4410);
    assert.strictEqual(r.body.cartId, id);
    assert.strictEqual(r.body.promo, "SAVE10");
    assert.deepStrictEqual(r.body.items, [
      { sku: "TEE-1", name: "T-shirt", qty: 1 },
      { sku: "MUG-1", name: "Mug", qty: 2 },
    ]);

    const order = await getOrder(r.body.id);
    assert.strictEqual(order.status, 200);
    assert.deepStrictEqual(order.body, r.body);
  });

  test("checkout reserves exactly the ordered qty in the inventory", async () => {
    const before = await inventory("GET", "/stock/{sku}", undefined, { sku: "TEE-1" });
    assert.strictEqual(before.status, 200);
    const id = await newCart();
    assert.strictEqual((await addItem(id, { sku: "TEE-1", qty: 1 })).status, 201);
    const r = await checkout(id);
    assert.strictEqual(r.status, 201);
    assert.strictEqual(r.body.subtotal, 2500);
    assert.strictEqual(r.body.total, 2500);
    const after = await inventory("GET", "/stock/{sku}", undefined, { sku: "TEE-1" });
    assert.strictEqual(after.body.available, before.body.available - 1);
  });

  test("a missing cart answers 404 and a checked-out cart answers 400 without a new order", async () => {
    const missing = await checkout("999999");
    assert.strictEqual(missing.status, 404);
    assert.deepStrictEqual(missing.body, { error: "cart not found" });

    const id = await newCart();
    assert.strictEqual((await addItem(id, { sku: "MUG-1", qty: 1 })).status, 201);
    const placed = await checkout(id);
    assert.strictEqual(placed.status, 201);
    const again = await checkout(id);
    assert.strictEqual(again.status, 400);
    assert.deepStrictEqual(again.body, { error: "cart is empty" });
    const next = String(Number(placed.body.id) + 1);
    const nextOrder = await getOrder(next);
    // Another test running alongside may place the next order; it must not be one for this cart.
    if (nextOrder.status === 200) assert.notStrictEqual(nextOrder.body.cartId, id);
    else assert.strictEqual(nextOrder.status, 404);
  });
});
