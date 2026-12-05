// Checkout priced with the product list the API loaded from the inventory service.
// Started from a Skyramp integration draft (POST /api/carts -> POST items -> POST /api/checkout -> GET order).
// Checkout reserves inventory stock, so these tests run one after another.
import { test, expect } from "@playwright/test";
import { API_URL, INVENTORY_URL, addItem, applyPromo, createCart, getCart, send } from "../support/shop-api";

test.describe.configure({ mode: "serial" });

const stockOf = async (sku: string): Promise<number> => {
  const reply = await send(INVENTORY_URL, "GET", "/stock/{sku}", { pathParams: { sku } });
  expect(reply.status).toBe(200);
  return reply.body.available;
};
const checkout = (cartId: string) => send(API_URL, "POST", "/api/checkout", { body: { cartId } });

async function cartWith(items: { sku: string; qty: number }[]): Promise<string> {
  const created = await createCart();
  expect(created.status).toBe(201);
  for (const item of items) expect((await addItem(created.body.id, item)).status).toBe(201);
  return created.body.id;
}

test("checkout prices the order with inventory's prices and reserves stock", async () => {
  const mugBefore = await stockOf("MUG-1");
  const teeBefore = await stockOf("TEE-1");
  const id = await cartWith([{ sku: "MUG-1", qty: 1 }, { sku: "TEE-1", qty: 1 }]);

  const placed = await checkout(id);
  expect(placed.status).toBe(201);
  expect(placed.body.subtotal).toBe(3700);
  expect(placed.body.discount).toBe(0);
  expect(placed.body.total).toBe(3700);
  expect(placed.body.items).toEqual([
    { sku: "MUG-1", name: "Mug", qty: 1 },
    { sku: "TEE-1", name: "T-shirt", qty: 1 },
  ]);

  const order = await send(API_URL, "GET", "/api/orders/{id}", { pathParams: { id: placed.body.id } });
  expect(order.status).toBe(200);
  expect(order.body).toEqual(placed.body);
  expect(await stockOf("MUG-1")).toBe(mugBefore - 1);
  expect(await stockOf("TEE-1")).toBe(teeBefore - 1);
});

test("checkout with an amount promo discounts the inventory-priced order", async () => {
  const id = await cartWith([{ sku: "TEE-1", qty: 2 }]);
  expect((await applyPromo(id, "FIVEOFF")).status).toBe(200);
  const placed = await checkout(id);
  expect(placed.status).toBe(201);
  expect(placed.body.subtotal).toBe(5000);
  expect(placed.body.discount).toBe(500);
  expect(placed.body.total).toBe(4500);
  expect(placed.body.promo).toBe("FIVEOFF");
  expect(placed.body.items).toEqual([{ sku: "TEE-1", name: "T-shirt", qty: 2 }]);
});

test("checkout of an out-of-stock product is refused and the cart is kept", async () => {
  expect(await stockOf("CAP-1")).toBe(0);
  const id = await cartWith([{ sku: "CAP-1", qty: 1 }]);
  const refused = await checkout(id);
  expect(refused.status).toBe(409);
  expect(refused.body.error).toContain("CAP-1");
  expect(refused.body.error).toContain("not enough stock");
  expect(refused.body.id).toBeUndefined();
  const cart = await getCart(id);
  expect(cart.body.items).toEqual([{ sku: "CAP-1", name: "Cap", qty: 1 }]);
  expect(cart.body.subtotal).toBe(1800);
});
