// From a Skyramp contract draft (api-health.spec.js): with inventory started first, the API starts and serves.
import { test, SkyrampClient } from "@skyramp/skyramp";
import assert from "assert";
import { API_URL, jsonBody, statusOf } from "../support/shop-api";

test("the API started after inventory answers its health check and creates carts", async () => {
  const client = new SkyrampClient();

  const healthGetResponse = await client.sendRequest({ url: API_URL, path: "/health", method: "GET" });
  assert.strictEqual(statusOf(healthGetResponse), 200, "status code");
  assert.deepStrictEqual(jsonBody(healthGetResponse), { status: "ok" });

  const cartsPostResponse = await client.sendRequest({ url: API_URL, path: "/api/carts", method: "POST", body: "{}" });
  assert.strictEqual(statusOf(cartsPostResponse), 201, "status code");
  const cart = jsonBody(cartsPostResponse);
  assert.strictEqual(typeof cart.id, "string");
  assert.notStrictEqual(cart.id, "");
  assert.deepStrictEqual(cart.items, []);
});
