// Addresses of the shop services and small helpers the shop API tests share.
import { SkyrampClient, getBaseUrl } from "@skyramp/skyramp";
import assert from "assert";

export const API_URL = getBaseUrl("SKYRAMP_TEST_SERVICE_URL_API", "http://localhost:3000");
export const INVENTORY_URL = getBaseUrl("SKYRAMP_TEST_SERVICE_URL_INVENTORY", "http://localhost:4000");

/** The parsed JSON body of a Skyramp response. */
export const bodyOf = (response: { responseBody?: string }): any => JSON.parse(response.responseBody || "null");

/** Creates an empty cart through POST /api/carts and returns its id. */
export async function newCart(client: SkyrampClient): Promise<string> {
  const cartsPostResponse = await client.sendRequest({
    url: API_URL,
    path: "/api/carts",
    method: "POST",
    body: `{}`,
  });
  assert.strictEqual(cartsPostResponse.statusCode, 201, "status code");
  return bodyOf(cartsPostResponse).id;
}

/** The product list the inventory service serves at GET /products. */
export async function inventoryProducts(client: SkyrampClient): Promise<Record<string, { name: string; price: number }>> {
  const productsGetResponse = await client.sendRequest({ url: INVENTORY_URL, path: "/products", method: "GET" });
  assert.strictEqual(productsGetResponse.statusCode, 200, "status code");
  return bodyOf(productsGetResponse).products;
}
