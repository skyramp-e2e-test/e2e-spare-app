// Requests to the catalog API's price endpoint, shared by the price tests.
import { SkyrampClient, getBaseUrl } from "@skyramp/skyramp";

export const URL = getBaseUrl("SKYRAMP_TEST_SERVICE_URL_API", "http://localhost:3000");

export function authHeaders(): Record<string, string> {
  const headers: Record<string, string> = {};
  if (process.env.SKYRAMP_TEST_TOKEN && process.env.SKYRAMP_TEST_TOKEN != "") {
    headers["Authorization"] = "Bearer " + process.env.SKYRAMP_TEST_TOKEN;
  }
  return headers;
}

export interface PriceResponse {
  statusCode: number;
  body: any;
}

/** GET /api/items/{id}/price, with the given query (none when undefined). */
export async function getPrice(client: SkyrampClient, id: string | number, query?: Record<string, string>): Promise<PriceResponse> {
  const response = await client.sendRequest({
    url: URL,
    path: "/api/items/{id}/price",
    method: "GET",
    headers: authHeaders(),
    pathParams: { id: String(id) },
    ...(query ? { queryParams: query } : {}),
  });
  return { statusCode: response.statusCode, body: JSON.parse(response.responseBody) };
}

/** The id of the product the app's setup seeds: "Seed Widget", 1000 cents. */
export async function seedWidgetId(client: SkyrampClient): Promise<number> {
  const response = await client.sendRequest({ url: URL, path: "/api/items", method: "GET", headers: authHeaders() });
  const items: { id: number; name: string; price_cents: number }[] = JSON.parse(response.responseBody).items;
  const seed = items.find((item) => item.name === "Seed Widget" && item.price_cents === 1000);
  if (!seed) throw new Error("seeded product 'Seed Widget' (1000 cents) not found in GET /api/items");
  return seed.id;
}
