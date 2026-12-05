// Carts priced from the product list the API loads from the inventory service at start.
// Started from a Skyramp integration draft (cart -> item -> promo -> remove -> read back).
const { test, getResponseValue } = require("@skyramp/skyramp");
const assert = require("assert");
import { API_URL, client, json, createCart, postItem, getCart, inventoryProducts } from "../support/shop-api";

test.describe("cart pricing from the inventory price list", () => {
  test("the API is up and serves carts once inventory was started first", async () => {
    const health = await client.sendRequest({ url: API_URL, path: "/health", method: "GET" });
    assert.strictEqual(health.statusCode, 200, "status code");
    assert.deepStrictEqual(json(health), { status: "ok" });

    const cartsPostResponse = await client.sendRequest({ url: API_URL, path: "/api/carts", method: "POST", body: "{}" });
    assert.strictEqual(cartsPostResponse.statusCode, 201, "status code");
    assert.deepStrictEqual(getResponseValue(cartsPostResponse, "items"), []);
    assert.strictEqual(getResponseValue(cartsPostResponse, "subtotal"), 0);
  });

  test("each inventory product can be added and is priced at the inventory price", async () => {
    const products = await inventoryProducts();
    const expectedPrices: Record<string, number> = { "MUG-1": 1200, "TEE-1": 2500, "CAP-1": 1800 };
    assert.deepStrictEqual(Object.keys(products).sort(), Object.keys(expectedPrices).sort());
    for (const [sku, price] of Object.entries(expectedPrices)) {
      assert.strictEqual(products[sku].price, price, `inventory price of ${sku}`);
      const cart = await createCart();
      const itemsPostResponse = await postItem(cart.id, { sku, qty: 2 });
      assert.strictEqual(itemsPostResponse.statusCode, 201, `status code for ${sku}`);
      assert.strictEqual(getResponseValue(itemsPostResponse, "subtotal"), price * 2, `subtotal for ${sku}`);
      assert.strictEqual(getResponseValue(itemsPostResponse, "discount"), 0, `discount for ${sku}`);
      assert.strictEqual(getResponseValue(itemsPostResponse, "total"), price * 2, `total for ${sku}`);
    }

    const cart = await createCart();
    assert.strictEqual((await postItem(cart.id, { sku: "MUG-1", qty: 2 })).statusCode, 201);
    assert.strictEqual((await postItem(cart.id, { sku: "TEE-1", qty: 1 })).statusCode, 201);
    const cartsCartsGetResponse = await getCart(cart.id);
    assert.strictEqual(cartsCartsGetResponse.statusCode, 200, "status code");
    const body = json(cartsCartsGetResponse);
    assert.strictEqual(body.subtotal, 4900);
    assert.strictEqual(body.discount, 0);
    assert.strictEqual(body.total, 4900);
  });

  test("a sku not in the inventory list is refused and nothing is added", async () => {
    const cart = await createCart();
    for (const sku of ["NOPE-1", "mug-1"]) {
      const itemsPostResponse = await postItem(cart.id, { sku, qty: 1 });
      assert.strictEqual(itemsPostResponse.statusCode, 404, `status code for ${sku}`);
      assert.deepStrictEqual(json(itemsPostResponse), { error: "unknown sku" });
    }
    const body = json(await getCart(cart.id));
    assert.deepStrictEqual(body.items, []);
    assert.strictEqual(body.subtotal, 0);
  });

  test("a cart line carries the inventory product name and a repeated sku stays one line", async () => {
    const products = await inventoryProducts();
    assert.strictEqual(products["MUG-1"].name, "Mug");
    const cart = await createCart();
    const first = await postItem(cart.id, { sku: "MUG-1", qty: 1 });
    assert.strictEqual(first.statusCode, 201, "status code");
    assert.deepStrictEqual(json(first).items, [{ sku: "MUG-1", name: "Mug", qty: 1 }]);

    const second = await postItem(cart.id, { sku: "MUG-1", qty: 2 });
    assert.strictEqual(second.statusCode, 201, "status code");
    assert.deepStrictEqual(json(second).items, [{ sku: "MUG-1", name: "Mug", qty: 3 }]);
    assert.strictEqual(json(second).subtotal, 3600);

    const read = json(await getCart(cart.id));
    assert.deepStrictEqual(read.items, [{ sku: "MUG-1", name: "Mug", qty: 3 }]);
    assert.strictEqual(read.subtotal, 3600);
    assert.strictEqual(read.total, 3600);
  });

  test("a promo code discounts the subtotal computed from the loaded prices", async () => {
    const cart = await createCart();
    assert.strictEqual((await postItem(cart.id, { sku: "MUG-1", qty: 2 })).statusCode, 201);
    const promoPostResponse = await client.sendRequest({
      url: API_URL,
      path: "/api/carts/{carts}/promo",
      method: "POST",
      body: JSON.stringify({ code: "save10" }),
      pathParams: { carts: cart.id },
    });
    assert.strictEqual(promoPostResponse.statusCode, 200, "status code");
    assert.strictEqual(getResponseValue(promoPostResponse, "promo"), "SAVE10");
    assert.strictEqual(getResponseValue(promoPostResponse, "subtotal"), 2400);
    assert.strictEqual(getResponseValue(promoPostResponse, "discount"), 240);
    assert.strictEqual(getResponseValue(promoPostResponse, "total"), 2160);

    const tee = await createCart();
    assert.strictEqual((await postItem(tee.id, { sku: "TEE-1", qty: 1 })).statusCode, 201);
    const fiveOff = await client.sendRequest({
      url: API_URL,
      path: "/api/carts/{carts}/promo",
      method: "POST",
      body: JSON.stringify({ code: "FIVEOFF" }),
      pathParams: { carts: tee.id },
    });
    assert.strictEqual(fiveOff.statusCode, 200, "status code");
    assert.strictEqual(getResponseValue(fiveOff, "promo"), "FIVEOFF");
    assert.strictEqual(getResponseValue(fiveOff, "subtotal"), 2500);
    assert.strictEqual(getResponseValue(fiveOff, "discount"), 500);
    assert.strictEqual(getResponseValue(fiveOff, "total"), 2000);
  });
});
