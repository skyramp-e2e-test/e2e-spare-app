// From a Skyramp integration draft (cart-pricing.spec.js): carts priced and named from the product list the
// API loads from the inventory service at start. Carts cannot be deleted through the API (no DELETE route).
import { test, SkyrampClient } from "@skyramp/skyramp";
import assert from "assert";
import { API_URL, addItem, getCart, inventoryProducts, jsonBody, newCart, statusOf } from "../support/shop-api";

test.describe("cart pricing from the inventory product list", () => {
  test.setTimeout(60000);

  test("a cart is priced with the prices GET /products of inventory lists", async () => {
    const client = new SkyrampClient();
    const products = await inventoryProducts(client);
    const expected = 2 * products["MUG-1"].price + products["TEE-1"].price;
    assert.strictEqual(expected, 4900, "inventory prices: 2*1200 + 2500");

    const cartsPostResponse = await client.sendRequest({ url: API_URL, path: "/api/carts", method: "POST", body: "{}" });
    assert.strictEqual(statusOf(cartsPostResponse), 201, "status code");
    const cartId = jsonBody(cartsPostResponse).id;

    const itemsPostResponse = await addItem(client, cartId, { sku: "MUG-1", qty: 2 });
    assert.strictEqual(statusOf(itemsPostResponse), 201, "status code");
    assert.strictEqual(jsonBody(itemsPostResponse).subtotal, 2400);

    const itemsPost1Response = await addItem(client, cartId, { sku: "TEE-1", qty: 1 });
    assert.strictEqual(statusOf(itemsPost1Response), 201, "status code");
    const added = jsonBody(itemsPost1Response);
    assert.strictEqual(added.subtotal, 4900);
    assert.strictEqual(added.subtotal, expected);
    assert.strictEqual(added.discount, 0);
    assert.strictEqual(added.total, 4900);

    const cartsCartsGetResponse = await getCart(client, cartId);
    assert.strictEqual(statusOf(cartsCartsGetResponse), 200, "status code");
    const read = jsonBody(cartsCartsGetResponse);
    assert.strictEqual(read.subtotal, 4900);
    assert.strictEqual(read.discount, 0);
    assert.strictEqual(read.total, 4900);
  });

  test("a large quantity is priced with the inventory price", async () => {
    const client = new SkyrampClient();
    const cartId = await newCart(client);
    const response = await addItem(client, cartId, { sku: "TEE-1", qty: 1000 });
    assert.strictEqual(statusOf(response), 201, "status code");
    const cart = jsonBody(response);
    assert.strictEqual(cart.subtotal, 2500000);
    assert.strictEqual(cart.total, 2500000);
  });

  test("every listed product can be added and its cart line carries the inventory name", async () => {
    const client = new SkyrampClient();
    const products = await inventoryProducts(client);
    assert.deepStrictEqual(Object.keys(products), ["MUG-1", "TEE-1", "CAP-1"]);
    const cartId = await newCart(client);

    for (const sku of ["MUG-1", "TEE-1", "CAP-1"]) {
      const response = await addItem(client, cartId, { sku, qty: 1 });
      assert.strictEqual(statusOf(response), 201, `add ${sku}: status code`);
    }
    const afterAdds = jsonBody(await getCart(client, cartId));
    assert.deepStrictEqual(afterAdds.items, [
      { sku: "MUG-1", name: "Mug", qty: 1 },
      { sku: "TEE-1", name: "T-shirt", qty: 1 },
      { sku: "CAP-1", name: "Cap", qty: 1 },
    ]);
    for (const line of afterAdds.items) assert.strictEqual(line.name, products[line.sku].name, `${line.sku} name`);

    const again = await addItem(client, cartId, { sku: "MUG-1", qty: 1 });
    assert.strictEqual(statusOf(again), 201, "status code");
    const read = jsonBody(await getCart(client, cartId));
    assert.deepStrictEqual(read.items, [
      { sku: "MUG-1", name: "Mug", qty: 2 },
      { sku: "TEE-1", name: "T-shirt", qty: 1 },
      { sku: "CAP-1", name: "Cap", qty: 1 },
    ]);
  });

  test("a sku the inventory product list does not have is refused and the cart is left as it was", async () => {
    const client = new SkyrampClient();
    const cartId = await newCart(client);
    assert.strictEqual(statusOf(await addItem(client, cartId, { sku: "MUG-1", qty: 1 })), 201, "status code");
    const before = jsonBody(await getCart(client, cartId));
    assert.deepStrictEqual(before.items, [{ sku: "MUG-1", name: "Mug", qty: 1 }]);
    assert.strictEqual(before.subtotal, 1200);

    for (const body of [{ sku: "NOPE-1", qty: 1 }, { sku: "mug-1", qty: 1 }, { sku: "MUG-1 ", qty: 1 }, { qty: 1 }]) {
      const response = await addItem(client, cartId, body);
      assert.strictEqual(statusOf(response), 404, `${JSON.stringify(body)}: status code`);
      assert.deepStrictEqual(jsonBody(response), { error: "unknown sku" }, `${JSON.stringify(body)}: body`);
    }

    const after = jsonBody(await getCart(client, cartId));
    assert.deepStrictEqual(after, before);
  });

  test("removing an item recomputes the cart total from the loaded prices", async () => {
    const client = new SkyrampClient();
    const cartId = await newCart(client);
    assert.strictEqual(statusOf(await addItem(client, cartId, { sku: "MUG-1", qty: 1 })), 201, "status code");
    const both = await addItem(client, cartId, { sku: "TEE-1", qty: 1 });
    assert.strictEqual(statusOf(both), 201, "status code");
    assert.strictEqual(jsonBody(both).subtotal, 3700);

    const itemsItemsDeleteResponse = await client.sendRequest({
      url: API_URL,
      path: "/api/carts/{carts}/items/{items}",
      method: "DELETE",
      pathParams: { carts: cartId, items: "TEE-1" },
    });
    assert.strictEqual(statusOf(itemsItemsDeleteResponse), 200, "status code");
    const removed = jsonBody(itemsItemsDeleteResponse);
    assert.deepStrictEqual(removed.items, [{ sku: "MUG-1", name: "Mug", qty: 1 }]);
    assert.strictEqual(removed.subtotal, 1200);
    assert.strictEqual(removed.total, 1200);

    const read = jsonBody(await getCart(client, cartId));
    assert.deepStrictEqual(read.items, [{ sku: "MUG-1", name: "Mug", qty: 1 }]);
    assert.strictEqual(read.subtotal, 1200);
    assert.strictEqual(read.total, 1200);
  });
});
