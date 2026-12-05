// Carts priced and named from the product list the shop API loads from the inventory service at start.
import { test, SkyrampClient, getResponseValue } from "@skyramp/skyramp";
import assert from "assert";
import { API_URL, bodyOf, inventoryProducts, newCart } from "../shop-api";

test("prices a cart line with the price inventory lists for its sku", async () => {
  test.setTimeout(60000);

  // Invocation of Skyramp Client
  const client = new SkyrampClient();
  const products = await inventoryProducts(client);

  // Request Body
  const cartsPostRequestBody = `{}`;

  // Execute Request
  const cartsPostResponse = await client.sendRequest({
    url: API_URL,
    path: "/api/carts",
    method: "POST",
    body: cartsPostRequestBody,
  });

  assert.strictEqual(cartsPostResponse.statusCode, 201, "status code");
  assert.notStrictEqual(getResponseValue(cartsPostResponse, "id"), null, "value should not be null");

  // Request Body
  const itemsPostRequestBody = `{
    "qty": 2,
    "sku": "MUG-1"
  }`;

  // Execute Request
  const itemsPostResponse = await client.sendRequest({
    url: API_URL,
    path: "/api/carts/{carts}/items",
    method: "POST",
    body: itemsPostRequestBody,
    pathParams: { carts: getResponseValue(cartsPostResponse, "id") },
  });

  assert.strictEqual(itemsPostResponse.statusCode, 201, "status code");
  assert.strictEqual(bodyOf(itemsPostResponse).subtotal, 2 * products["MUG-1"].price);
  assert.strictEqual(bodyOf(itemsPostResponse).subtotal, 2400);
  assert.strictEqual(bodyOf(itemsPostResponse).total, 2400);

  // Request Body
  const itemsPostRequestBody1 = `{
    "qty": 1,
    "sku": "TEE-1"
  }`;

  // Execute Request
  const itemsPostResponse1 = await client.sendRequest({
    url: API_URL,
    path: "/api/carts/{carts}/items",
    method: "POST",
    body: itemsPostRequestBody1,
    pathParams: { carts: getResponseValue(cartsPostResponse, "id") },
  });

  assert.strictEqual(itemsPostResponse1.statusCode, 201, "status code");
  assert.strictEqual(bodyOf(itemsPostResponse1).subtotal, 2 * 1200 + 2500);
  assert.strictEqual(bodyOf(itemsPostResponse1).total, 4900);

  // Execute Request
  const cartsGetResponse = await client.sendRequest({
    url: API_URL,
    path: "/api/carts/{carts}",
    method: "GET",
    pathParams: { carts: getResponseValue(cartsPostResponse, "id") },
  });

  assert.strictEqual(cartsGetResponse.statusCode, 200, "status code");
  assert.strictEqual(bodyOf(cartsGetResponse).subtotal, 4900);
  assert.strictEqual(bodyOf(cartsGetResponse).discount, 0);
  assert.strictEqual(bodyOf(cartsGetResponse).total, 4900);
});

test("every product inventory lists can be added to a cart", async () => {
  const client = new SkyrampClient();
  const skus = Object.keys(await inventoryProducts(client));
  assert.deepStrictEqual([...skus].sort(), ["CAP-1", "MUG-1", "TEE-1"]);
  const cartId = await newCart(client);
  for (const sku of skus) {
    const itemsPostResponse = await client.sendRequest({
      url: API_URL,
      path: "/api/carts/{carts}/items",
      method: "POST",
      body: JSON.stringify({ sku, qty: 1 }),
      pathParams: { carts: cartId },
    });
    assert.strictEqual(itemsPostResponse.statusCode, 201, `POST ${sku} status code`);
    assert.ok(bodyOf(itemsPostResponse).items.some((i: { sku: string }) => i.sku === sku), `cart holds a ${sku} line`);
  }
  const cartsGetResponse = await client.sendRequest({ url: API_URL, path: "/api/carts/{carts}", method: "GET", pathParams: { carts: cartId } });
  assert.deepStrictEqual(bodyOf(cartsGetResponse).items.map((i: { sku: string }) => i.sku).sort(), ["CAP-1", "MUG-1", "TEE-1"]);
});

test("refuses a sku the inventory product list does not hold and leaves the cart empty", async () => {
  const client = new SkyrampClient();
  const cartId = await newCart(client);
  const bodies = [
    { sku: "NOPE-1", qty: 1 },
    { sku: "mug-1", qty: 1 },
    { sku: " MUG-1", qty: 1 },
    { sku: "MUG-1 ", qty: 1 },
    { sku: "", qty: 1 },
    { qty: 1 },
  ];
  for (const body of bodies) {
    const itemsPostResponse = await client.sendRequest({
      url: API_URL,
      path: "/api/carts/{carts}/items",
      method: "POST",
      body: JSON.stringify(body),
      pathParams: { carts: cartId },
    });
    assert.strictEqual(itemsPostResponse.statusCode, 404, `${JSON.stringify(body)} status code`);
    assert.deepStrictEqual(bodyOf(itemsPostResponse), { error: "unknown sku" }, `${JSON.stringify(body)} body`);
  }
  const cartsGetResponse = await client.sendRequest({ url: API_URL, path: "/api/carts/{carts}", method: "GET", pathParams: { carts: cartId } });
  assert.strictEqual(cartsGetResponse.statusCode, 200, "status code");
  assert.deepStrictEqual(bodyOf(cartsGetResponse).items, []);
  assert.strictEqual(bodyOf(cartsGetResponse).subtotal, 0);
  assert.strictEqual(bodyOf(cartsGetResponse).total, 0);
});

test("started after inventory, the API answers health and serves a new empty cart", async () => {
  const client = new SkyrampClient();
  const healthGetResponse = await client.sendRequest({ url: API_URL, path: "/health", method: "GET" });
  assert.strictEqual(healthGetResponse.statusCode, 200, "status code");
  assert.deepStrictEqual(bodyOf(healthGetResponse), { status: "ok" });
  const cartsPostResponse = await client.sendRequest({ url: API_URL, path: "/api/carts", method: "POST", body: `{}` });
  assert.strictEqual(cartsPostResponse.statusCode, 201, "status code");
  const cart = bodyOf(cartsPostResponse);
  assert.strictEqual(typeof cart.id, "string");
  assert.deepStrictEqual(cart.items, []);
  assert.strictEqual(cart.subtotal, 0);
  assert.strictEqual(cart.discount, 0);
  assert.strictEqual(cart.total, 0);
});

test("cart prices for each product are the same as before the move", async () => {
  const client = new SkyrampClient();
  const before: Record<string, number> = { "MUG-1": 1200, "TEE-1": 2500, "CAP-1": 1800 };
  for (const [sku, price] of Object.entries(before)) {
    const cartId = await newCart(client);
    const itemsPostResponse = await client.sendRequest({
      url: API_URL,
      path: "/api/carts/{carts}/items",
      method: "POST",
      body: JSON.stringify({ sku, qty: 1 }),
      pathParams: { carts: cartId },
    });
    assert.strictEqual(itemsPostResponse.statusCode, 201, `${sku} status code`);
    assert.strictEqual(bodyOf(itemsPostResponse).subtotal, price, `${sku} subtotal`);
  }
  const cartId = await newCart(client);
  let last;
  for (const sku of Object.keys(before)) {
    last = await client.sendRequest({
      url: API_URL,
      path: "/api/carts/{carts}/items",
      method: "POST",
      body: JSON.stringify({ sku, qty: 1 }),
      pathParams: { carts: cartId },
    });
    assert.strictEqual(last.statusCode, 201, `${sku} status code`);
  }
  assert.strictEqual(bodyOf(last!).subtotal, 5500);
  assert.strictEqual(bodyOf(last!).total, 5500);
});

test("a new cart line carries the product name from inventory", async () => {
  const client = new SkyrampClient();
  const products = await inventoryProducts(client);
  const cartId = await newCart(client);
  const itemsPostResponse = await client.sendRequest({
    url: API_URL,
    path: "/api/carts/{carts}/items",
    method: "POST",
    body: `{"sku": "MUG-1", "qty": 2}`,
    pathParams: { carts: cartId },
  });
  assert.strictEqual(itemsPostResponse.statusCode, 201, "status code");
  assert.strictEqual(products["MUG-1"].name, "Mug");
  assert.deepStrictEqual(bodyOf(itemsPostResponse).items, [{ sku: "MUG-1", name: products["MUG-1"].name, qty: 2 }]);
  const cartsGetResponse = await client.sendRequest({ url: API_URL, path: "/api/carts/{carts}", method: "GET", pathParams: { carts: cartId } });
  assert.deepStrictEqual(bodyOf(cartsGetResponse).items, [{ sku: "MUG-1", name: "Mug", qty: 2 }]);

  for (const [sku, name] of [["TEE-1", "T-shirt"], ["CAP-1", "Cap"]]) {
    const otherCart = await newCart(client);
    const response = await client.sendRequest({
      url: API_URL,
      path: "/api/carts/{carts}/items",
      method: "POST",
      body: JSON.stringify({ sku, qty: 1 }),
      pathParams: { carts: otherCart },
    });
    assert.strictEqual(response.statusCode, 201, `${sku} status code`);
    assert.deepStrictEqual(bodyOf(response).items, [{ sku, name, qty: 1 }]);
  }
});

test("adding the same sku again adds to its line and keeps its name", async () => {
  const client = new SkyrampClient();
  const cartId = await newCart(client);
  for (const qty of [1, 2]) {
    const response = await client.sendRequest({
      url: API_URL,
      path: "/api/carts/{carts}/items",
      method: "POST",
      body: JSON.stringify({ sku: "MUG-1", qty }),
      pathParams: { carts: cartId },
    });
    assert.strictEqual(response.statusCode, 201, `qty ${qty} status code`);
  }
  const cartsGetResponse = await client.sendRequest({ url: API_URL, path: "/api/carts/{carts}", method: "GET", pathParams: { carts: cartId } });
  assert.deepStrictEqual(bodyOf(cartsGetResponse).items, [{ sku: "MUG-1", name: "Mug", qty: 3 }]);
  assert.strictEqual(bodyOf(cartsGetResponse).subtotal, 3600);
});

test("removing a line recomputes the subtotal from the loaded prices", async () => {
  const client = new SkyrampClient();
  const cartId = await newCart(client);
  let added;
  for (const sku of ["MUG-1", "TEE-1"]) {
    added = await client.sendRequest({
      url: API_URL,
      path: "/api/carts/{carts}/items",
      method: "POST",
      body: JSON.stringify({ sku, qty: 1 }),
      pathParams: { carts: cartId },
    });
    assert.strictEqual(added.statusCode, 201, `${sku} status code`);
  }
  assert.strictEqual(bodyOf(added!).subtotal, 3700);
  const itemsDeleteResponse = await client.sendRequest({
    url: API_URL,
    path: "/api/carts/{carts}/items/{sku}",
    method: "DELETE",
    pathParams: { carts: cartId, sku: "MUG-1" },
  });
  assert.strictEqual(itemsDeleteResponse.statusCode, 200, "status code");
  assert.strictEqual(bodyOf(itemsDeleteResponse).subtotal, 2500);
  assert.strictEqual(bodyOf(itemsDeleteResponse).total, 2500);
  assert.deepStrictEqual(bodyOf(itemsDeleteResponse).items, [{ sku: "TEE-1", name: "T-shirt", qty: 1 }]);
});
