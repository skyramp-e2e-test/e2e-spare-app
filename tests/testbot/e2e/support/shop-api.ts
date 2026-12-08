// Shared by the shop API tests: the service addresses and the calls several test files make.
import { SkyrampClient, getBaseUrl } from "@skyramp/skyramp";

export const API_URL = getBaseUrl("SKYRAMP_TEST_SERVICE_URL_API", "http://localhost:3000");
export const INVENTORY_URL = getBaseUrl("SKYRAMP_TEST_SERVICE_URL_INVENTORY", "http://localhost:4000");

/** The parsed JSON body of a Skyramp client response. */
export function jsonBody(response: any): any {
  return JSON.parse(response.responseBody);
}

/** The status code of a Skyramp client response. */
export function statusOf(response: any): number {
  return response.statusCode;
}

/** GET /products on the inventory service: the product list the API loads at start. */
export async function inventoryProducts(client: SkyrampClient): Promise<Record<string, { name: string; price: number }>> {
  const response = await client.sendRequest({ url: INVENTORY_URL, path: "/products", method: "GET" });
  if (statusOf(response) !== 200) throw new Error(`inventory GET /products answered ${statusOf(response)}`);
  return jsonBody(response).products;
}

/** POST /api/carts: a new, empty cart. */
export async function newCart(client: SkyrampClient): Promise<string> {
  const response = await client.sendRequest({ url: API_URL, path: "/api/carts", method: "POST", body: "{}" });
  if (statusOf(response) !== 201) throw new Error(`POST /api/carts answered ${statusOf(response)}`);
  return jsonBody(response).id;
}

/** POST /api/carts/:id/items. */
export function addItem(client: SkyrampClient, cartId: string, body: object) {
  return client.sendRequest({
    url: API_URL,
    path: "/api/carts/{carts}/items",
    method: "POST",
    body: JSON.stringify(body),
    pathParams: { carts: cartId },
  });
}

/** GET /api/carts/:id. */
export function getCart(client: SkyrampClient, cartId: string) {
  return client.sendRequest({ url: API_URL, path: "/api/carts/{carts}", method: "GET", pathParams: { carts: cartId } });
}
