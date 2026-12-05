// A cart takes one promo code (Pasted text AC1): POST /api/carts/:id/promo refuses a second application.
// Started from a Skyramp contract draft for the promo route.
import { test } from "@skyramp/skyramp";
import assert from "assert";
import { applyPromo, cartWith, emptyCart, getCart, patchItem } from "./support/shop-api";

const ALREADY_APPLIED = "a promo code is already applied to this cart";

let made: string[] = [];
test.afterEach(async () => {
  for (const id of made) await emptyCart(id);
  made = [];
});

/** A cart with TEE-1 x2 (subtotal 5000) and SAVE10 applied. */
async function cartWithSave10() {
  const c = await cartWith([{ sku: "TEE-1", qty: 2 }]);
  made.push(c.id);
  const r = await applyPromo(c.id, "SAVE10");
  assert.strictEqual(r.status, 200, "first SAVE10 is applied");
  assert.strictEqual(r.body.promo, "SAVE10");
  assert.strictEqual(r.body.subtotal, 5000);
  assert.strictEqual(r.body.discount, 500);
  return c;
}

test("applying the same promo code twice is refused and the discount is not doubled (Pasted text AC1)", async () => {
  const c = await cartWithSave10();
  const again = await applyPromo(c.id, "SAVE10");
  assert.strictEqual(again.status, 409, "status code");
  assert.deepStrictEqual(again.body, { error: ALREADY_APPLIED });
  const after = await getCart(c.id);
  assert.strictEqual(after.promo, "SAVE10");
  assert.strictEqual(after.subtotal, 5000);
  assert.strictEqual(after.discount, 500);
  assert.strictEqual(after.total, 4500);
});

test("the same code in another case or with spaces is still a second application (Pasted text AC1)", async () => {
  const c = await cartWithSave10();
  const again = await applyPromo(c.id, " save10 ");
  assert.strictEqual(again.status, 409, "status code");
  assert.deepStrictEqual(again.body, { error: ALREADY_APPLIED });
  const after = await getCart(c.id);
  assert.strictEqual(after.promo, "SAVE10");
  assert.strictEqual(after.discount, 500);
  assert.strictEqual(after.total, 4500);
});

test("a second, different code is refused so codes never stack (Pasted text AC1)", async () => {
  const c = await cartWithSave10();
  const other = await applyPromo(c.id, "FIVEOFF");
  assert.strictEqual(other.status, 409, "status code");
  assert.deepStrictEqual(other.body, { error: ALREADY_APPLIED });
  const after = await getCart(c.id);
  assert.strictEqual(after.promo, "SAVE10");
  assert.strictEqual(after.subtotal, 5000);
  assert.strictEqual(after.discount, 500);
  assert.strictEqual(after.total, 4500);
});

test("after a PATCH of the quantity the code still cannot be applied again and the discount follows once (Pasted text AC1)", async () => {
  const c = await cartWithSave10();
  const p = await patchItem(c.id, "TEE-1", `{"qty":4}`);
  assert.strictEqual(p.status, 200, "PATCH status");
  assert.strictEqual(p.body.subtotal, 10000);
  assert.strictEqual(p.body.discount, 1000);
  assert.strictEqual(p.body.total, 9000);

  const again = await applyPromo(c.id, "SAVE10");
  assert.strictEqual(again.status, 409, "status code");
  assert.deepStrictEqual(again.body, { error: ALREADY_APPLIED });
  const after = await getCart(c.id);
  assert.strictEqual(after.promo, "SAVE10");
  assert.strictEqual(after.subtotal, 10000);
  assert.strictEqual(after.discount, 1000);
  assert.strictEqual(after.total, 9000);
});
