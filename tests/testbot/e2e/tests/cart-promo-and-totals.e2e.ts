// Cart totals, item removal and promo codes on prices loaded from the inventory service.
// Started from a Skyramp integration draft (POST /api/carts -> POST items -> POST promo twice).
import { test, expect } from "@playwright/test";
import { addItem, applyPromo, createCart, getCart, removeItem } from "../support/shop-api";

const ALREADY_APPLIED = { error: "a promo code is already applied to this cart" };

async function cartWith(items: { sku: string; qty: number }[]): Promise<string> {
  const created = await createCart();
  expect(created.status).toBe(201);
  for (const item of items) expect((await addItem(created.body.id, item)).status).toBe(201);
  return created.body.id;
}

test("removing a line updates the subtotal and total", async () => {
  const id = await cartWith([{ sku: "MUG-1", qty: 2 }, { sku: "TEE-1", qty: 1 }]);
  expect((await getCart(id)).body.subtotal).toBe(4900);
  const removed = await removeItem(id, "TEE-1");
  expect(removed.status).toBe(200);
  expect(removed.body.items).toEqual([{ sku: "MUG-1", name: "Mug", qty: 2 }]);
  expect(removed.body.subtotal).toBe(2400);
  expect(removed.body.total).toBe(2400);
  const again = await removeItem(id, "TEE-1");
  expect(again.status).toBe(404);
  expect(again.body).toEqual({ error: "item not in cart" });
  const cart = await getCart(id);
  expect(cart.body.subtotal).toBe(2400);
  expect(cart.body.total).toBe(2400);
});

test("applying the same promo code twice is refused and the discount stays", async () => {
  const id = await cartWith([{ sku: "MUG-1", qty: 1 }]);
  const first = await applyPromo(id, "SAVE10");
  expect(first.status).toBe(200);
  expect(first.body.discount).toBe(120);
  expect(first.body.total).toBe(1080);
  const second = await applyPromo(id, "SAVE10");
  expect(second.status).toBe(409);
  expect(second.body).toEqual(ALREADY_APPLIED);
  const cart = await getCart(id);
  expect(cart.body.promo).toBe("SAVE10");
  expect(cart.body.discount).toBe(120);
  expect(cart.body.total).toBe(1080);
});
