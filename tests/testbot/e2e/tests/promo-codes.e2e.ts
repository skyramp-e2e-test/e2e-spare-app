// From a Skyramp integration draft (promo-codes.spec.js): promo discounts on carts priced from the product list
// the API loads from the inventory service, and a cart takes only one promo code.
import { test, SkyrampClient } from "@skyramp/skyramp";
import assert from "assert";
import { API_URL, addItem, jsonBody, newCart, statusOf } from "../support/shop-api";

function applyPromo(client: SkyrampClient, cartId: string, code: string) {
  return client.sendRequest({
    url: API_URL,
    path: "/api/carts/{carts}/promo",
    method: "POST",
    body: JSON.stringify({ code }),
    pathParams: { carts: cartId },
  });
}

async function cartWith(client: SkyrampClient, skus: string[]): Promise<string> {
  const cartId = await newCart(client);
  for (const sku of skus) assert.strictEqual(statusOf(await addItem(client, cartId, { sku, qty: 1 })), 201, `add ${sku}`);
  return cartId;
}

test.describe("promo codes on loaded prices", () => {
  test.setTimeout(60000);

  test("SAVE10 takes 10% of the subtotal computed with the loaded prices", async () => {
    const client = new SkyrampClient();
    const cartId = await cartWith(client, ["MUG-1", "TEE-1"]);
    const promoPostResponse = await applyPromo(client, cartId, "save10");
    assert.strictEqual(statusOf(promoPostResponse), 200, "status code");
    const cart = jsonBody(promoPostResponse);
    assert.strictEqual(cart.promo, "SAVE10");
    assert.strictEqual(cart.subtotal, 3700);
    assert.strictEqual(cart.discount, 370);
    assert.strictEqual(cart.total, 3330);
  });
});
