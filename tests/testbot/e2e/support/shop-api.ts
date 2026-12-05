// Requests to the shop API and the inventory service through the Skyramp client, with the JSON body parsed.
import { SkyrampClient, getBaseUrl } from "@skyramp/skyramp";

export const API_URL = getBaseUrl("SKYRAMP_TEST_SERVICE_URL_API", "http://localhost:3000");
export const INVENTORY_URL = getBaseUrl("SKYRAMP_TEST_SERVICE_URL_INVENTORY", "http://localhost:4000");

export type Reply = { status: number; body: any };

export async function send(
  client: SkyrampClient,
  url: string,
  method: string,
  path: string,
  body?: unknown,
  pathParams?: Record<string, string>,
): Promise<Reply> {
  const response: any = await client.sendRequest({
    url,
    path,
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    pathParams,
  } as any);
  const text = response.responseBody ?? "";
  let parsed: any = text;
  try {
    parsed = text === "" ? null : JSON.parse(text);
  } catch {
    // not JSON: keep the text
  }
  return { status: response.statusCode, body: parsed };
}

/** Creates an empty cart and returns its id. */
export async function newCart(client: SkyrampClient): Promise<string> {
  const r = await send(client, API_URL, "POST", "/api/carts", {});
  if (r.status !== 201) throw new Error(`POST /api/carts answered ${r.status}`);
  return String(r.body.id);
}

export const addItem = (client: SkyrampClient, cartId: string, item: unknown) =>
  send(client, API_URL, "POST", "/api/carts/{cart_id}/items", item, { cart_id: cartId });

export const getCart = (client: SkyrampClient, cartId: string) =>
  send(client, API_URL, "GET", "/api/carts/{cart_id}", undefined, { cart_id: cartId });

export const applyPromo = (client: SkyrampClient, cartId: string, code: unknown) =>
  send(client, API_URL, "POST", "/api/carts/{cart_id}/promo", { code }, { cart_id: cartId });

/** The product list the inventory service serves at GET /products. */
export async function inventoryProducts(client: SkyrampClient): Promise<Record<string, { name: string; price: number }>> {
  const r = await send(client, INVENTORY_URL, "GET", "/products");
  if (r.status !== 200) throw new Error(`inventory GET /products answered ${r.status}`);
  return r.body.products;
}
