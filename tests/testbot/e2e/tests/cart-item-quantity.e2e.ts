// Setting an item's quantity with PATCH /api/carts/:id/items/:sku, and the limit of 10 of one item per cart
// on PATCH and on POST /api/carts/:id/items. Started from a Skyramp contract draft for the PATCH route.
import { test } from "@skyramp/skyramp";
import assert from "assert";
import { addItem, cartWith, createCart, emptyCart, getCart, patchItem, send } from "./support/shop-api";

const WHOLE_QTY_ERROR = "qty must be a whole number, 0 or more";
const LIMIT_ERROR = "at most 10 of one item per cart";

let made: string[] = [];
test.afterEach(async () => {
  for (const id of made) await emptyCart(id);
  made = [];
});
const track = <T extends { id: string }>(c: T): T => {
  made.push(c.id);
  return c;
};

test("PATCH sets a line's quantity rather than adding to it, and totals follow", async () => {
  const c = track(await cartWith([{ sku: "MUG-1", qty: 2 }]));

  const r = await patchItem(c.id, "MUG-1", `{"qty":3}`);
  assert.strictEqual(r.status, 200, "status code");
  assert.deepStrictEqual(r.body, { id: c.id, items: [{ sku: "MUG-1", qty: 3 }], promo: null, subtotal: 3600, discount: 0, total: 3600 });
  assert.deepStrictEqual(await getCart(c.id), r.body, "GET shows what PATCH answered");

  const r2 = await patchItem(c.id, "MUG-1", `{"qty":1}`);
  assert.strictEqual(r2.status, 200, "status code");
  const after = await getCart(c.id);
  assert.deepStrictEqual(after.items, [{ sku: "MUG-1", qty: 1 }]);
  assert.strictEqual(after.subtotal, 1200);
  assert.strictEqual(after.total, 1200);
});

test("PATCH with qty 0 removes the item and keeps the other lines", async () => {
  const c = track(await cartWith([{ sku: "MUG-1", qty: 2 }, { sku: "CAP-1", qty: 1 }]));

  const r = await patchItem(c.id, "MUG-1", `{"qty":0}`);
  assert.strictEqual(r.status, 200, "status code");
  assert.deepStrictEqual(r.body.items, [{ sku: "CAP-1", qty: 1 }]);
  assert.strictEqual(r.body.subtotal, 1800);
  const after = await getCart(c.id);
  assert.deepStrictEqual(after.items, [{ sku: "CAP-1", qty: 1 }]);
  assert.strictEqual(after.subtotal, 1800);
  assert.strictEqual(after.total, 1800);

  const again = await patchItem(c.id, "MUG-1", `{"qty":1}`);
  assert.strictEqual(again.status, 404, "the removed item is no longer in the cart");
  assert.deepStrictEqual(again.body, { error: "item not in cart" });
});

test("PATCH for a sku not in the cart answers 404 like DELETE and creates no line", async () => {
  const c = track(await cartWith([{ sku: "MUG-1", qty: 2 }]));

  const known = await patchItem(c.id, "TEE-1", `{"qty":2}`);
  const unknown = await patchItem(c.id, "NOPE-9", `{"qty":2}`);
  const del = await send("DELETE", "/api/carts/{id}/items/{sku}", undefined, { id: c.id, sku: "TEE-1" });
  assert.strictEqual(del.status, 404);
  assert.deepStrictEqual(del.body, { error: "item not in cart" });
  for (const r of [known, unknown]) {
    assert.strictEqual(r.status, del.status, "same status as DELETE for an absent sku");
    assert.deepStrictEqual(r.body, del.body, "same error as DELETE for an absent sku");
  }
  const after = await getCart(c.id);
  assert.deepStrictEqual(after.items, [{ sku: "MUG-1", qty: 2 }]);
  assert.strictEqual(after.subtotal, 2400);
});

test("PATCH on a cart that does not exist answers 404 cart not found, like GET", async () => {
  const r = await patchItem("999999", "MUG-1", `{"qty":2}`);
  const g = await send("GET", "/api/carts/{id}", undefined, { id: "999999" });
  assert.strictEqual(g.status, 404);
  assert.deepStrictEqual(g.body, { error: "cart not found" });
  assert.strictEqual(r.status, 404, "status code");
  assert.deepStrictEqual(r.body, { error: "cart not found" });
});

test("PATCH refuses a negative, fractional, non-numeric or missing qty and leaves the line", async () => {
  const c = track(await cartWith([{ sku: "MUG-1", qty: 2 }]));
  for (const body of [`{"qty":-1}`, `{"qty":2.5}`, `{"qty":"abc"}`, `{}`]) {
    const r = await patchItem(c.id, "MUG-1", body);
    assert.strictEqual(r.status, 400, `status for ${body}`);
    assert.deepStrictEqual(r.body, { error: WHOLE_QTY_ERROR }, `error for ${body}`);
    const after = await getCart(c.id);
    assert.deepStrictEqual(after.items, [{ sku: "MUG-1", qty: 2 }], `line after ${body}`);
  }
});

test("PATCH with qty null is refused and does not remove the item", async () => {
  const c = track(await cartWith([{ sku: "MUG-1", qty: 2 }]));
  const r = await patchItem(c.id, "MUG-1", `{"qty":null}`);
  const after = await getCart(c.id);
  assert.strictEqual(r.status, 400, `status for {"qty":null}: ${JSON.stringify(r.body)}`);
  assert.deepStrictEqual(after.items, [{ sku: "MUG-1", qty: 2 }]);
  assert.strictEqual(after.subtotal, 2400);
});

test("PATCH with a blank string, false or empty array qty is refused and does not remove the item", async () => {
  const outcomes: string[] = [];
  for (const body of [`{"qty":""}`, `{"qty":" "}`, `{"qty":false}`, `{"qty":[]}`]) {
    const c = track(await cartWith([{ sku: "MUG-1", qty: 2 }]));
    const r = await patchItem(c.id, "MUG-1", body);
    const after = await getCart(c.id);
    outcomes.push(`${body} -> ${r.status}, items ${JSON.stringify(after.items)}, subtotal ${after.subtotal}`);
  }
  assert.deepStrictEqual(outcomes, [
    `{"qty":""} -> 400, items [{"sku":"MUG-1","qty":2}], subtotal 2400`,
    `{"qty":" "} -> 400, items [{"sku":"MUG-1","qty":2}], subtotal 2400`,
    `{"qty":false} -> 400, items [{"sku":"MUG-1","qty":2}], subtotal 2400`,
    `{"qty":[]} -> 400, items [{"sku":"MUG-1","qty":2}], subtotal 2400`,
  ]);
});

test("PATCH to exactly 10 is accepted", async () => {
  const c = track(await cartWith([{ sku: "MUG-1", qty: 2 }]));
  const r = await patchItem(c.id, "MUG-1", `{"qty":10}`);
  assert.strictEqual(r.status, 200, "status code");
  const after = await getCart(c.id);
  assert.deepStrictEqual(after.items, [{ sku: "MUG-1", qty: 10 }]);
  assert.strictEqual(after.subtotal, 12000);
});

test("PATCH above 10 is refused with the limit error and keeps the previous quantity", async () => {
  const c = track(await cartWith([{ sku: "MUG-1", qty: 2 }]));
  for (const body of [`{"qty":11}`, `{"qty":1000000}`]) {
    const r = await patchItem(c.id, "MUG-1", body);
    assert.strictEqual(r.status, 400, `status for ${body}`);
    assert.deepStrictEqual(r.body, { error: LIMIT_ERROR }, `error for ${body}`);
  }
  const after = await getCart(c.id);
  assert.deepStrictEqual(after.items, [{ sku: "MUG-1", qty: 2 }]);
  assert.strictEqual(after.subtotal, 2400);
});

test("POST items accepts 10 of an item at once and refuses 11 without creating a line", async () => {
  const a = track(await createCart());
  const ok = await addItem(a.id, "MUG-1", 10);
  assert.strictEqual(ok.status, 201, "status code");
  assert.deepStrictEqual(ok.body.items, [{ sku: "MUG-1", qty: 10 }]);
  assert.deepStrictEqual((await getCart(a.id)).items, [{ sku: "MUG-1", qty: 10 }]);

  const b = track(await createCart());
  const tooMany = await addItem(b.id, "MUG-1", 11);
  assert.strictEqual(tooMany.status, 400, "status code");
  assert.deepStrictEqual(tooMany.body, { error: LIMIT_ERROR });
  assert.deepStrictEqual((await getCart(b.id)).items, []);
});

test("POST items counts the existing line: reaching 10 is accepted, passing it is refused with no partial add", async () => {
  const c = track(await cartWith([{ sku: "MUG-1", qty: 6 }]));

  const over = await addItem(c.id, "MUG-1", 5);
  assert.strictEqual(over.status, 400, "6 + 5 is refused");
  assert.deepStrictEqual(over.body, { error: LIMIT_ERROR });
  assert.deepStrictEqual((await getCart(c.id)).items, [{ sku: "MUG-1", qty: 6 }]);

  const exact = await addItem(c.id, "MUG-1", 4);
  assert.strictEqual(exact.status, 201, "6 + 4 is accepted");
  assert.deepStrictEqual(exact.body.items, [{ sku: "MUG-1", qty: 10 }]);

  const one = await addItem(c.id, "MUG-1", 1);
  assert.strictEqual(one.status, 400, "10 + 1 is refused");
  assert.deepStrictEqual(one.body, { error: LIMIT_ERROR });
  assert.deepStrictEqual((await getCart(c.id)).items, [{ sku: "MUG-1", qty: 10 }]);
});

test("the limit is per item: 10 of one sku does not stop adding 10 of another", async () => {
  const c = track(await cartWith([{ sku: "MUG-1", qty: 10 }]));
  const r = await addItem(c.id, "TEE-1", 10);
  assert.strictEqual(r.status, 201, "status code");
  const after = await getCart(c.id);
  assert.deepStrictEqual(after.items, [{ sku: "MUG-1", qty: 10 }, { sku: "TEE-1", qty: 10 }]);
  assert.strictEqual(after.subtotal, 37000);
});

test("POST items of the same sku below the limit merges into one line", async () => {
  const c = track(await createCart());
  const first = await addItem(c.id, "MUG-1", 2);
  assert.strictEqual(first.status, 201);
  const second = await addItem(c.id, "MUG-1", 3);
  assert.strictEqual(second.status, 201);
  const after = await getCart(c.id);
  assert.deepStrictEqual(after.items, [{ sku: "MUG-1", qty: 5 }]);
  assert.strictEqual(after.subtotal, 6000);
});
