// Contract test for GET /checkout (FEATURE_NEW_CHECKOUT=on): the page's markup carries the Promo code field.
// Started from a Skyramp contract draft.
import { test, SkyrampClient, getBaseUrl } from "@skyramp/skyramp";
import assert from "assert";

// URL for test requests
const URL = getBaseUrl("SKYRAMP_TEST_BASE_URL", "http://localhost:3000");

test("checkout page markup has a labelled Promo code input and a promo note", async () => {
  // Invocation of Skyramp Client
  const client = new SkyrampClient();
  // The store's checkout page needs no authentication.
  const headers: Record<string, string> = {};

  // Execute Request
  const checkoutGetResponse = await client.sendRequest({
    url: URL,
    path: "/checkout",
    method: "GET",
    headers: headers,
  });

  assert.strictEqual(checkoutGetResponse.statusCode, 200, "status code");
  const contentType = Object.entries(checkoutGetResponse.responseHeaders ?? {})
    .find(([k]) => k.toLowerCase() === "content-type")?.[1];
  assert.match(String(contentType), /^text\/html/, "content type");
  const body: string = checkoutGetResponse.responseBody;
  assert.match(body, /<label>\s*Promo code\s*<input id="promo" name="promo">\s*<\/label>/, "Promo code input inside its label");
  assert.match(body, /<p id="promo-note"><\/p>/, "empty promo note");
  const at = (marker: string) => body.indexOf(marker);
  assert.ok(at('id="cart"') >= 0 && at('id="cart"') < at('id="promo"'), "Promo code field after the cart list");
  assert.ok(at('id="promo"') < at('id="total"'), "Promo code field before the total");
});
