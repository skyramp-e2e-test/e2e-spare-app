// Requests to the shop API and the inventory service, through the Skyramp client, shared by the API tests.
import { SkyrampClient, getBaseUrl } from "@skyramp/skyramp";

export const API_URL = getBaseUrl("SKYRAMP_TEST_SERVICE_URL_API", "http://localhost:3000");
export const INVENTORY_URL = getBaseUrl("SKYRAMP_TEST_SERVICE_URL_INVENTORY", "http://localhost:4000");

export type Reply = { status: number; body: any };

const client = new SkyrampClient();

export async function send(
  url: string,
  method: string,
  path: string,
  body?: unknown,
  pathParams?: Record<string, string>,
): Promise<Reply> {
  const r = await client.sendRequest({
    url,
    path,
    method,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    ...(pathParams ? { pathParams } : {}),
  });
  let parsed: any = r.responseBody;
  try {
    parsed = JSON.parse(r.responseBody);
  } catch {
    /* not JSON: keep the text */
  }
  return { status: r.statusCode, body: parsed };
}

export const api = (method: string, path: string, body?: unknown, pathParams?: Record<string, string>) =>
  send(API_URL, method, path, body, pathParams);
export const inventory = (method: string, path: string, body?: unknown, pathParams?: Record<string, string>) =>
  send(INVENTORY_URL, method, path, body, pathParams);

/** A new, empty cart; returns its id. */
export async function newCart(): Promise<string> {
  const r = await api("POST", "/api/carts", {});
  if (r.status !== 201) throw new Error(`POST /api/carts answered ${r.status}`);
  return r.body.id;
}

/** The inventory product list (GET /products), keyed by SKU. */
export async function inventoryProducts(): Promise<Record<string, { name: string; price: number }>> {
  const r = await inventory("GET", "/products");
  if (r.status !== 200) throw new Error(`inventory GET /products answered ${r.status}`);
  return r.body.products;
}
