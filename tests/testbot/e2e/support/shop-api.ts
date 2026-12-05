// Requests to the shop API and the inventory service that the cart and checkout tests share.
const { SkyrampClient, getBaseUrl } = require("@skyramp/skyramp");

export const API_URL: string = getBaseUrl("SKYRAMP_TEST_SERVICE_URL_API", "http://localhost:3000");
export const INVENTORY_URL: string = getBaseUrl("SKYRAMP_TEST_SERVICE_URL_INVENTORY", "http://localhost:4000");

export const client = new SkyrampClient();

/** The parsed JSON body of a Skyramp response. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const json = (response: { responseBody?: string }): any => JSON.parse(response.responseBody || "null");

/** POST /api/carts: a new, empty cart. */
export async function createCart() {
  const response = await client.sendRequest({ url: API_URL, path: "/api/carts", method: "POST", body: "{}" });
  if (response.statusCode !== 201) throw new Error(`POST /api/carts answered ${response.statusCode}`);
  return json(response);
}

/** POST /api/carts/{id}/items with the body given as is. */
export function postItem(cartId: string, body: unknown) {
  return client.sendRequest({
    url: API_URL,
    path: "/api/carts/{carts}/items",
    method: "POST",
    body: JSON.stringify(body),
    pathParams: { carts: cartId },
  });
}

/** GET /api/carts/{id}. */
export function getCart(cartId: string) {
  return client.sendRequest({ url: API_URL, path: "/api/carts/{carts}", method: "GET", pathParams: { carts: cartId } });
}

/** GET /products on the inventory service: the price list the API loads at start. */
export async function inventoryProducts(): Promise<Record<string, { name: string; price: number }>> {
  const response = await client.sendRequest({ url: INVENTORY_URL, path: "/products", method: "GET" });
  if (response.statusCode !== 200) throw new Error(`inventory GET /products answered ${response.statusCode}`);
  return json(response).products;
}
