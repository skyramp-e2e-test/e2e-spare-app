// Checkout API (POST /api/checkout, GET /api/orders/:id) with carts shaped by PATCH /api/carts/:id/items/:sku
// and the 10-per-item cap. Started from a Skyramp integration draft.
//
// Inventory stock is in memory and shared: a fresh app has MUG-1 25, TEE-1 10, CAP-1 0. This file reserves
// 23 MUG-1 and 10 TEE-1 in all, so each cart is checked out once and stock deltas are asserted around each
// checkout. Restart the app (.skyramp/sut/teardown.sh, then setup.sh) before running this file again.
// Tests in this file run in order in one worker; the TEE-1 maximum checkout runs after every other TEE-1 read.
import { test, SkyrampClient, getBaseUrl } from "@skyramp/skyramp";
import { expect } from "@playwright/test";

// URL for test requests
const URL_localhost = getBaseUrl("SKYRAMP_TEST_SERVICE_URL_API", "http://localhost:3000");
const URL_inventory = getBaseUrl("SKYRAMP_TEST_SERVICE_URL_INVENTORY", "http://localhost:4000");

// Invocation of Skyramp Client
const client = new SkyrampClient();

type Reply = { status: number; body: any };

async function call(method: string, path: string, body?: unknown, url: string = URL_localhost): Promise<Reply> {
  const response = await client.sendRequest({
    url,
    path,
    method,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const raw = response.responseBody as unknown;
  let parsed: any = raw;
  if (typeof raw === "string") {
    try {
      parsed = raw === "" ? null : JSON.parse(raw);
    } catch {
      parsed = raw;
    }
  }
  return { status: response.statusCode, body: parsed };
}

async function newCart(...items: Array<{ sku: string; qty: number }>): Promise<string> {
  const created = await call("POST", "/api/carts", {});
  expect(created.status).toBe(201);
  const id = String(created.body.id);
  for (const item of items) {
    const added = await call("POST", `/api/carts/${id}/items`, item);
    expect(added.status).toBe(201);
  }
  return id;
}

async function available(sku: string): Promise<number> {
  const r = await call("GET", `/stock/${sku}`, undefined, URL_inventory);
  expect(r.status).toBe(200);
  return r.body.available;
}

const patchQty = (cartId: string, sku: string, body: unknown) => call("PATCH", `/api/carts/${cartId}/items/${sku}`, body);

test.describe("checkout of carts shaped by PATCH quantities (Pasted text AC1)", () => {
  test.setTimeout(60000);

  test("checkout reserves and orders the quantity set with PATCH", async () => {
    const id = await newCart({ sku: "MUG-1", qty: 1 });
    const patched = await patchQty(id, "MUG-1", { qty: 3 });
    expect(patched.status).toBe(200);
    const before = await available("MUG-1");

    const order = await call("POST", "/api/checkout", { cartId: id });
    expect(order.status).toBe(201);
    expect(order.body.items).toEqual([{ sku: "MUG-1", qty: 3 }]);
    expect(order.body.subtotal).toBe(3600);
    expect(order.body.discount).toBe(0);
    expect(order.body.total).toBe(3600);
    expect(await available("MUG-1")).toBe(before - 3);
  });

  test("a cart whose only line was set to 0 with PATCH is empty at checkout", async () => {
    const id = await newCart({ sku: "MUG-1", qty: 2 });
    const patched = await patchQty(id, "MUG-1", { qty: 0 });
    expect(patched.status).toBe(200);
    const before = await available("MUG-1");

    const r = await call("POST", "/api/checkout", { cartId: id });
    expect(r.status).toBe(400);
    expect(r.body).toEqual({ error: "cart is empty" });
    expect(await available("MUG-1")).toBe(before);
  });

  test("a line set to 0 with PATCH beside other lines is neither reserved nor ordered", async () => {
    const id = await newCart({ sku: "MUG-1", qty: 2 }, { sku: "TEE-1", qty: 1 });
    const patched = await patchQty(id, "TEE-1", { qty: 0 });
    expect(patched.status).toBe(200);
    const mugBefore = await available("MUG-1");
    const teeBefore = await available("TEE-1");

    const order = await call("POST", "/api/checkout", { cartId: id });
    expect(order.status).toBe(201);
    expect(order.body.items).toEqual([{ sku: "MUG-1", qty: 2 }]);
    expect(order.body.subtotal).toBe(2400);
    expect(order.body.total).toBe(2400);
    expect(await available("TEE-1")).toBe(teeBefore);
    expect(await available("MUG-1")).toBe(mugBefore - 2);
  });

  test("order totals follow the PATCH-set quantity and promo code, and the order reads back the same", async () => {
    const id = await newCart({ sku: "MUG-1", qty: 1 });
    expect((await patchQty(id, "MUG-1", { qty: 4 })).status).toBe(200);
    expect((await call("POST", `/api/carts/${id}/promo`, { code: "SAVE10" })).status).toBe(200);
    const before = await available("MUG-1");

    const order = await call("POST", "/api/checkout", { cartId: id });
    expect(order.status).toBe(201);
    expect(order.body.items).toEqual([{ sku: "MUG-1", qty: 4 }]);
    expect(order.body.promo).toBe("SAVE10");
    expect(order.body.subtotal).toBe(4800);
    expect(order.body.discount).toBe(480);
    expect(order.body.total).toBe(4320);
    expect(await available("MUG-1")).toBe(before - 4);

    const read = await call("GET", `/api/orders/${order.body.id}`);
    expect(read.status).toBe(200);
    expect(read.body).toEqual(order.body);
  });

  test("after checkout the cart is emptied and later edits of it leave the placed order unchanged", async () => {
    const id = await newCart({ sku: "MUG-1", qty: 3 });
    const before = await available("MUG-1");
    const order = await call("POST", "/api/checkout", { cartId: id });
    expect(order.status).toBe(201);
    expect(await available("MUG-1")).toBe(before - 3);
    const orderId = order.body.id;

    const cart = await call("GET", `/api/carts/${id}`);
    expect(cart.status).toBe(200);
    expect(cart.body.items).toEqual([]);
    expect(cart.body.promo).toBeNull();
    expect(cart.body.total).toBe(0);

    const stale = await patchQty(id, "MUG-1", { qty: 4 });
    expect(stale.status).toBe(404);
    expect(stale.body).toEqual({ error: "item not in cart" });

    expect((await call("POST", `/api/carts/${id}/items`, { sku: "MUG-1", qty: 1 })).status).toBe(201);
    const again = await patchQty(id, "MUG-1", { qty: 7 });
    expect(again.status).toBe(200);
    expect(again.body.items).toEqual([{ sku: "MUG-1", qty: 7 }]);

    const read = await call("GET", `/api/orders/${orderId}`);
    expect(read.status).toBe(200);
    expect(read.body.items).toEqual([{ sku: "MUG-1", qty: 3 }]);
    expect(read.body.subtotal).toBe(3600);
  });

  test("checkout of a PATCH-set quantity the inventory cannot reserve is refused and the cart is kept", async () => {
    const id = await newCart({ sku: "CAP-1", qty: 1 });
    expect((await patchQty(id, "CAP-1", { qty: 2 })).status).toBe(200);

    const r = await call("POST", "/api/checkout", { cartId: id });
    expect(r.status).toBe(409);
    expect(r.body.error).toContain("CAP-1");
    expect(r.body.error).toContain("not enough stock");
    expect(r.body.id).toBeUndefined();

    const cart = await call("GET", `/api/carts/${id}`);
    expect(cart.status).toBe(200);
    expect(cart.body.items).toEqual([{ sku: "CAP-1", qty: 2 }]);
    expect(await available("CAP-1")).toBe(0);
  });

  test("an add refused by the 10-per-item cap leaves the line, so checkout orders the earlier quantity", async () => {
    const id = await newCart({ sku: "MUG-1", qty: 7 });
    const refused = await call("POST", `/api/carts/${id}/items`, { sku: "MUG-1", qty: 4 });
    expect(refused.status).toBe(400);
    expect(refused.body).toEqual({ error: "at most 10 of one item per cart" });
    const before = await available("MUG-1");

    const order = await call("POST", "/api/checkout", { cartId: id });
    expect(order.status).toBe(201);
    expect(order.body.items).toEqual([{ sku: "MUG-1", qty: 7 }]);
    expect(order.body.subtotal).toBe(8400);
    expect(await available("MUG-1")).toBe(before - 7);
  });

  test("PATCH refused for an invalid quantity leaves the line, so checkout orders the earlier quantity", async () => {
    const id = await newCart({ sku: "MUG-1", qty: 2 });
    for (const body of [{ qty: 11 }, { qty: -1 }, { qty: 2.5 }, { qty: "abc" }, {}]) {
      const r = await patchQty(id, "MUG-1", body);
      expect.soft(r.status, `PATCH ${JSON.stringify(body)}`).toBe(400);
    }
    const order = await call("POST", "/api/checkout", { cartId: id });
    expect(order.status).toBe(201);
    expect(order.body.items).toEqual([{ sku: "MUG-1", qty: 2 }]);
    expect(order.body.subtotal).toBe(2400);
  });

  test("PATCH with qty null is refused and keeps the line, so checkout still orders it", async () => {
    const id = await newCart({ sku: "MUG-1", qty: 2 });
    const r = await patchQty(id, "MUG-1", { qty: null });
    expect.soft(r.status).toBe(400);
    expect.soft(r.body).toEqual({ error: "qty must be a whole number, 0 or more" });

    const cart = await call("GET", `/api/carts/${id}`);
    expect.soft(cart.body.items).toEqual([{ sku: "MUG-1", qty: 2 }]);

    const order = await call("POST", "/api/checkout", { cartId: id });
    expect(order.status).toBe(201);
    expect(order.body.items).toEqual([{ sku: "MUG-1", qty: 2 }]);
    expect(order.body.subtotal).toBe(2400);
  });

  test("PATCH with a non-number qty (empty string, false, empty array, blank) is refused and keeps the line", async () => {
    for (const qty of ["", false, [], " "]) {
      const id = await newCart({ sku: "MUG-1", qty: 2 });
      const r = await patchQty(id, "MUG-1", { qty });
      expect.soft(r.status, `PATCH qty ${JSON.stringify(qty)}`).toBe(400);
      const cart = await call("GET", `/api/carts/${id}`);
      expect.soft(cart.body.items, `cart after PATCH qty ${JSON.stringify(qty)}`).toEqual([{ sku: "MUG-1", qty: 2 }]);
    }
  });

  test("checkout of a cart that does not exist is refused", async () => {
    const missing = await call("POST", "/api/checkout", { cartId: "999999" });
    expect(missing.status).toBe(404);
    expect(missing.body).toEqual({ error: "cart not found" });

    const noId = await call("POST", "/api/checkout", {});
    expect(noId.status).toBe(404);
    expect(noId.body).toEqual({ error: "cart not found" });
  });

  test("reading an order that does not exist is refused", async () => {
    const r = await call("GET", "/api/orders/999999");
    expect(r.status).toBe(404);
    expect(r.body).toEqual({ error: "order not found" });
  });

  // Runs after every other test that reads TEE-1 stock: it is the only one that reserves TEE-1.
  test("checkout of a cart holding the per-item maximum of 10, reached through PATCH, succeeds", async () => {
    const id = await newCart({ sku: "TEE-1", qty: 2 });
    const patched = await patchQty(id, "TEE-1", { qty: 10 });
    expect(patched.status).toBe(200);
    const before = await available("TEE-1");

    const order = await call("POST", "/api/checkout", { cartId: id });
    expect(order.status).toBe(201);
    expect(order.body.items).toEqual([{ sku: "TEE-1", qty: 10 }]);
    expect(order.body.subtotal).toBe(25000);
    expect(order.body.total).toBe(25000);
    expect(await available("TEE-1")).toBe(before - 10);
  });
});

test.describe("PATCH /api/carts/:id/items/:sku and the 10-per-item cap", () => {
  test.setTimeout(60000);

  test("PATCH sets an item's quantity and recomputes the totals", async () => {
    const id = await newCart({ sku: "MUG-1", qty: 1 });
    const r = await patchQty(id, "MUG-1", { qty: 3 });
    expect(r.status).toBe(200);
    expect(r.body.items).toEqual([{ sku: "MUG-1", qty: 3 }]);
    expect(r.body.subtotal).toBe(3600);
    expect(r.body.total).toBe(3600);

    const cart = await call("GET", `/api/carts/${id}`);
    expect(cart.status).toBe(200);
    expect(cart.body).toEqual(r.body);
  });

  test("PATCH with qty 0 removes the item", async () => {
    const id = await newCart({ sku: "MUG-1", qty: 2 }, { sku: "TEE-1", qty: 1 });
    const r = await patchQty(id, "TEE-1", { qty: 0 });
    expect(r.status).toBe(200);
    expect(r.body.items).toEqual([{ sku: "MUG-1", qty: 2 }]);
    expect(r.body.subtotal).toBe(2400);

    const cart = await call("GET", `/api/carts/${id}`);
    expect(cart.body.items).toEqual([{ sku: "MUG-1", qty: 2 }]);
    expect(cart.body.subtotal).toBe(2400);
  });

  test("PATCH above 10 is refused and leaves the line, 10 is accepted", async () => {
    const id = await newCart({ sku: "MUG-1", qty: 2 });
    const refused = await patchQty(id, "MUG-1", { qty: 11 });
    expect(refused.status).toBe(400);
    expect(refused.body).toEqual({ error: "at most 10 of one item per cart" });
    const cart = await call("GET", `/api/carts/${id}`);
    expect(cart.body.items).toEqual([{ sku: "MUG-1", qty: 2 }]);

    const ok = await patchQty(id, "MUG-1", { qty: 10 });
    expect(ok.status).toBe(200);
    expect(ok.body.items).toEqual([{ sku: "MUG-1", qty: 10 }]);
  });

  test("PATCH of an item not in the cart, or on a missing cart, is refused", async () => {
    const id = await newCart({ sku: "MUG-1", qty: 1 });
    const notInCart = await patchQty(id, "TEE-1", { qty: 2 });
    expect(notInCart.status).toBe(404);
    expect(notInCart.body).toEqual({ error: "item not in cart" });

    const noCart = await patchQty("999999", "MUG-1", { qty: 2 });
    expect(noCart.status).toBe(404);
    expect(noCart.body).toEqual({ error: "cart not found" });

    const cart = await call("GET", `/api/carts/${id}`);
    expect(cart.body.items).toEqual([{ sku: "MUG-1", qty: 1 }]);
  });

  test("adding an item so the line exceeds 10 is refused and leaves the line", async () => {
    const id = await newCart({ sku: "MUG-1", qty: 7 });
    const refused = await call("POST", `/api/carts/${id}/items`, { sku: "MUG-1", qty: 4 });
    expect(refused.status).toBe(400);
    expect(refused.body).toEqual({ error: "at most 10 of one item per cart" });
    const cart = await call("GET", `/api/carts/${id}`);
    expect(cart.body.items).toEqual([{ sku: "MUG-1", qty: 7 }]);

    const ok = await call("POST", `/api/carts/${id}/items`, { sku: "MUG-1", qty: 3 });
    expect(ok.status).toBe(201);
    expect(ok.body.items).toEqual([{ sku: "MUG-1", qty: 10 }]);
  });
});
