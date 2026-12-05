// Calls to the shop API and the inventory service through the Skyramp client, shared by the shop tests.
import { SkyrampClient, getBaseUrl } from "@skyramp/skyramp";

export const API_URL = getBaseUrl("SKYRAMP_TEST_SERVICE_URL_API", "http://localhost:3000");
export const INVENTORY_URL = getBaseUrl("SKYRAMP_TEST_SERVICE_URL_INVENTORY", "http://localhost:4000");

export type Reply = { status: number; body: any };

const client = new SkyrampClient();

export async function send(
  url: string,
  method: string,
  path: string,
  options: { body?: unknown; pathParams?: Record<string, string>; queryParams?: Record<string, string> } = {},
): Promise<Reply> {
  // ResponseV2 carries statusCode and responseBody at run time; its typings do not declare them.
  const response: any = await client.sendRequest({
    url,
    path,
    method,
    headers: { "Content-Type": "application/json" },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    pathParams: options.pathParams,
    queryParams: options.queryParams,
  });
  const text: string = response.responseBody || "";
  return { status: response.statusCode, body: text ? JSON.parse(text) : null };
}

export const createCart = () => send(API_URL, "POST", "/api/carts", { body: {} });
export const getCart = (id: string) => send(API_URL, "GET", "/api/carts/{id}", { pathParams: { id } });
export const addItem = (id: string, body: unknown) =>
  send(API_URL, "POST", "/api/carts/{id}/items", { body, pathParams: { id } });
export const removeItem = (id: string, sku: string) =>
  send(API_URL, "DELETE", "/api/carts/{id}/items/{sku}", { pathParams: { id, sku } });
export const applyPromo = (id: string, code: string) =>
  send(API_URL, "POST", "/api/carts/{id}/promo", { body: { code }, pathParams: { id } });
export const inventoryProducts = () => send(INVENTORY_URL, "GET", "/products");
