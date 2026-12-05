// Carts priced and named from the product list the API loads from the inventory service at start.
// Started from a Skyramp integration draft (POST /api/carts -> POST items -> GET cart).
import { test, expect } from "@playwright/test";
import { addItem, createCart, getCart, inventoryProducts, removeItem } from "../support/shop-api";

const EXPECTED_SKUS = ["MUG-1", "TEE-1", "CAP-1"];

async function newCartId(): Promise<string> {
  const created = await createCart();
  expect(created.status).toBe(201);
  return created.body.id;
}

test("a product inventory lists is added and priced with inventory's price", async () => {
  const products = (await inventoryProducts()).body.products;
  expect(products["MUG-1"].price).toBe(1200);
  expect(products["TEE-1"].price).toBe(2500);
  const id = await newCartId();

  const mug = await addItem(id, { sku: "MUG-1", qty: 2 });
  expect(mug.status).toBe(201);
  expect(mug.body.items).toEqual([{ sku: "MUG-1", name: "Mug", qty: 2 }]);
  expect(mug.body.subtotal).toBe(2400);
  expect(mug.body.subtotal).toBe(2 * products["MUG-1"].price);
  expect(mug.body.discount).toBe(0);
  expect(mug.body.total).toBe(2400);

  const tee = await addItem(id, { sku: "TEE-1", qty: 1 });
  expect(tee.status).toBe(201);
  const cart = await getCart(id);
  expect(cart.status).toBe(200);
  expect(cart.body.subtotal).toBe(4900);
  expect(cart.body.subtotal).toBe(2 * products["MUG-1"].price + products["TEE-1"].price);
  expect(cart.body.discount).toBe(0);
  expect(cart.body.total).toBe(4900);
});

test("every product inventory lists can be added, including one with no stock", async () => {
  const products = (await inventoryProducts()).body.products;
  expect(Object.keys(products).sort()).toEqual([...EXPECTED_SKUS].sort());
  expect(products["CAP-1"].price).toBe(1800);
  for (const sku of EXPECTED_SKUS) {
    const id = await newCartId();
    const added = await addItem(id, { sku, qty: 1 });
    expect(added.status, sku).toBe(201);
    expect(added.body.subtotal, sku).toBe(products[sku].price);
  }
});

test("a SKU inventory does not list is refused and the cart stays empty", async () => {
  const id = await newCartId();
  for (const sku of ["NOPE-1", "mug-1", " MUG-1", ""]) {
    const refused = await addItem(id, { sku, qty: 1 });
    expect(refused.status, JSON.stringify(sku)).toBe(404);
    expect(refused.body, JSON.stringify(sku)).toEqual({ error: "unknown sku" });
  }
  const cart = await getCart(id);
  expect(cart.body.items).toEqual([]);
  expect(cart.body.subtotal).toBe(0);
  expect(cart.body.total).toBe(0);
});

test("a cart line carries the product name inventory gives", async () => {
  const products = (await inventoryProducts()).body.products;
  const id = await newCartId();
  expect((await addItem(id, { sku: "MUG-1", qty: 2 })).status).toBe(201);
  let cart = await getCart(id);
  expect(cart.body.items).toEqual([{ sku: "MUG-1", name: "Mug", qty: 2 }]);
  expect(cart.body.items[0].name).toBe(products["MUG-1"].name);

  expect((await addItem(id, { sku: "MUG-1", qty: 1 })).status).toBe(201);
  cart = await getCart(id);
  expect(cart.body.items).toEqual([{ sku: "MUG-1", name: "Mug", qty: 3 }]);
  expect(cart.body.subtotal).toBe(3600);
});

test("the prices carts charge are the ones inventory /products lists", async () => {
  const products = (await inventoryProducts()).body.products;
  expect(Object.keys(products).sort()).toEqual([...EXPECTED_SKUS].sort());
  for (const sku of EXPECTED_SKUS) {
    const id = await newCartId();
    expect((await addItem(id, { sku, qty: 3 })).status, sku).toBe(201);
    expect((await getCart(id)).body.subtotal, sku).toBe(3 * products[sku].price);
  }
});

test("bad quantities and unknown carts are refused with the catalog loaded", async () => {
  const id = await newCartId();
  for (const qty of [0, -1, 1.5]) {
    const refused = await addItem(id, { sku: "MUG-1", qty });
    expect(refused.status, String(qty)).toBe(400);
    expect(refused.body, String(qty)).toEqual({ error: "qty must be a positive integer" });
  }
  expect([400, 404]).toContain((await addItem(id, {})).status);
  expect([400, 404]).toContain((await addItem(id, { sku: "NOPE-1", qty: 0 })).status);
  const cart = await getCart(id);
  expect(cart.body.items).toEqual([]);
  expect(cart.body.subtotal).toBe(0);

  const noCart = await addItem("999999", { sku: "MUG-1", qty: 1 });
  expect(noCart.status).toBe(404);
  expect(noCart.body).toEqual({ error: "cart not found" });
});

test("a quantity sent as a numeric string adds to the inventory-priced line", async () => {
  const id = await newCartId();
  expect((await addItem(id, { sku: "MUG-1", qty: 2 })).status).toBe(201);
  const again = await addItem(id, { sku: "MUG-1", qty: "1" });
  expect(again.status).toBe(201);
  expect(again.body.items).toEqual([{ sku: "MUG-1", name: "Mug", qty: 3 }]);
  expect(again.body.subtotal).toBe(3600);
});

test("a product added again after removal keeps its inventory name", async () => {
  const id = await newCartId();
  expect((await addItem(id, { sku: "MUG-1", qty: 2 })).status).toBe(201);
  expect((await addItem(id, { sku: "CAP-1", qty: 1 })).status).toBe(201);
  expect((await removeItem(id, "MUG-1")).status).toBe(200);
  expect((await addItem(id, { sku: "MUG-1", qty: 1 })).status).toBe(201);
  const cart = await getCart(id);
  expect(cart.body.items).toEqual([
    { sku: "CAP-1", name: "Cap", qty: 1 },
    { sku: "MUG-1", name: "Mug", qty: 1 },
  ]);
  expect(cart.body.subtotal).toBe(3000);
});
