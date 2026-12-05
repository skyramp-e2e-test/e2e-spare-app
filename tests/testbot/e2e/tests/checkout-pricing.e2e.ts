// Checkout priced from the product list the API loads from the inventory service at start.
// Started from a Skyramp integration draft (cart -> item -> checkout -> read the order back).
const { test, getResponseValue } = require("@skyramp/skyramp");
const assert = require("assert");
import { API_URL, INVENTORY_URL, client, json, createCart, postItem } from "../support/shop-api";

const available = async (sku: string): Promise<number> => {
  const response = await client.sendRequest({ url: INVENTORY_URL, path: "/stock/{sku}", method: "GET", pathParams: { sku } });
  assert.strictEqual(response.statusCode, 200, `GET /stock/${sku}`);
  return json(response).available;
};

test.describe("checkout pricing from the inventory price list", () => {
  test("checkout prices the order from the inventory list and keeps the line names", async () => {
    const before = await available("MUG-1");
    const cart = await createCart();
    assert.strictEqual((await postItem(cart.id, { sku: "MUG-1", qty: 2 })).statusCode, 201);

    const checkoutPostResponse = await client.sendRequest({
      url: API_URL,
      path: "/api/checkout",
      method: "POST",
      body: JSON.stringify({ cartId: cart.id }),
    });
    assert.strictEqual(checkoutPostResponse.statusCode, 201, "status code");
    const order = json(checkoutPostResponse);
    assert.strictEqual(order.cartId, cart.id);
    assert.deepStrictEqual(order.items, [{ sku: "MUG-1", name: "Mug", qty: 2 }]);
    assert.strictEqual(order.subtotal, 2400);
    assert.strictEqual(order.discount, 0);
    assert.strictEqual(order.total, 2400);

    const ordersGetResponse = await client.sendRequest({
      url: API_URL,
      path: "/api/orders/{orders}",
      method: "GET",
      pathParams: { orders: getResponseValue(checkoutPostResponse, "id") },
    });
    assert.strictEqual(ordersGetResponse.statusCode, 200, "status code");
    assert.deepStrictEqual(json(ordersGetResponse), order);

    assert.strictEqual(await available("MUG-1"), before - 2);
  });
});
