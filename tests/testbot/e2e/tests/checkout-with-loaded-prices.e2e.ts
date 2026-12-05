// Checkout, orders and promo codes with the price list the shop API loads from the inventory service.
import { test, SkyrampClient } from "@skyramp/skyramp";
import assert from "assert";
import { API_URL, bodyOf, newCart } from "../shop-api";

test("a placed order keeps each line with its product name", async () => {
  const client = new SkyrampClient();
  const cartId = await newCart(client);
  const itemsPostResponse = await client.sendRequest({
    url: API_URL,
    path: "/api/carts/{carts}/items",
    method: "POST",
    body: `{"sku": "MUG-1", "qty": 1}`,
    pathParams: { carts: cartId },
  });
  assert.strictEqual(itemsPostResponse.statusCode, 201, "status code");
  const checkoutPostResponse = await client.sendRequest({ url: API_URL, path: "/api/checkout", method: "POST", body: JSON.stringify({ cartId }) });
  assert.strictEqual(checkoutPostResponse.statusCode, 201, "status code");
  assert.deepStrictEqual(bodyOf(checkoutPostResponse).items, [{ sku: "MUG-1", name: "Mug", qty: 1 }]);
  const ordersGetResponse = await client.sendRequest({
    url: API_URL,
    path: "/api/orders/{orders}",
    method: "GET",
    pathParams: { orders: bodyOf(checkoutPostResponse).id },
  });
  assert.strictEqual(ordersGetResponse.statusCode, 200, "status code");
  assert.deepStrictEqual(bodyOf(ordersGetResponse).items, [{ sku: "MUG-1", name: "Mug", qty: 1 }]);
});
