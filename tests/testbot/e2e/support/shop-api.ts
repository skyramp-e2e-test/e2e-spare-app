// Shared calls to the shop API and the inventory service, sent through Skyramp's client.
import { SkyrampClient, getBaseUrl } from "@skyramp/skyramp";
import assert from "assert";

export const API_URL = getBaseUrl("SKYRAMP_TEST_SERVICE_URL_API", "http://localhost:3000");
export const INVENTORY_URL = getBaseUrl("SKYRAMP_TEST_SERVICE_URL_INVENTORY", "http://localhost:4000");

export type Reply = { status: number; body: any };

const client = new SkyrampClient();

/** Sends one request and returns its status and parsed JSON body. */
export async function send(
  url: string,
  method: string,
  path: string,
  body?: unknown,
  pathParams?: Record<string, string>,
): Promise<Reply> {
  const response = await client.sendRequest({
    url,
    path,
    method,
    headers: { "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    ...(pathParams ? { pathParams } : {}),
  });
  let parsed: any = null;
  try {
    parsed = response.responseBody ? JSON.parse(response.responseBody) : null;
  } catch {
    parsed = response.responseBody;
  }
  return { status: response.statusCode as number, body: parsed };
}

export const api = (method: string, path: string, body?: unknown, pathParams?: Record<string, string>) =>
  send(API_URL, method, path, body, pathParams);

export const inventory = (method: string, path: string, body?: unknown, pathParams?: Record<string, string>) =>
  send(INVENTORY_URL, method, path, body, pathParams);

export type Products = Record<string, { name: string; price: number }>;

/** The product list the inventory service serves at GET /products. */
export async function inventoryProducts(): Promise<Products> {
  const r = await inventory("GET", "/products");
  assert.strictEqual(r.status, 200, "GET /products status");
  return r.body.products;
}

/** Creates an empty cart and returns its id. */
export async function newCart(): Promise<string> {
  const r = await api("POST", "/api/carts", {});
  assert.strictEqual(r.status, 201, "POST /api/carts status");
  return r.body.id;
}

/** Adds an item to a cart and returns the reply. */
export const addItem = (cartId: string, item: Record<string, unknown>) =>
  api("POST", "/api/carts/{cart_id}/items", item, { cart_id: cartId });

export const getCart = (cartId: string) => api("GET", "/api/carts/{cart_id}", undefined, { cart_id: cartId });
