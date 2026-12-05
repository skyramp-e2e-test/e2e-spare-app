// Calls to the shop API shared by the cart, promo and checkout tests, through Skyramp's client.
import { SkyrampClient, getBaseUrl } from "@skyramp/skyramp";

export const URL = getBaseUrl("SKYRAMP_TEST_SERVICE_URL_API", "http://localhost:3000");
export const INVENTORY_URL = getBaseUrl("SKYRAMP_TEST_SERVICE_URL_INVENTORY", "http://localhost:4000");

export type Line = { sku: string; qty: number };
export type CartView = { id: string; items: Line[]; promo: string | null; subtotal: number; discount: number; total: number };
export type Reply = { status: number; body: any };

const client = new SkyrampClient();

function headers(): Record<string, string> {
  const h: Record<string, string> = {};
  if (process.env.SKYRAMP_TEST_TOKEN && process.env.SKYRAMP_TEST_TOKEN != "") {
    h["Authorization"] = "Bearer " + process.env.SKYRAMP_TEST_TOKEN;
  }
  return h;
}

/** Sends one request; `body` is sent as given (a JSON text), so a test can send exact bodies such as {"qty":null}. */
export async function send(
  method: string,
  path: string,
  body?: string,
  pathParams?: Record<string, string>,
  url: string = URL,
): Promise<Reply> {
  const req: any = { url, path, method, headers: headers(), pathParams };
  if (body !== undefined) req.body = body;
  const res: any = await client.sendRequest(req);
  let parsed: any = res.responseBody;
  try {
    parsed = JSON.parse(res.responseBody);
  } catch {
    /* not JSON: keep the text */
  }
  return { status: res.statusCode, body: parsed };
}

export async function createCart(): Promise<CartView> {
  const r = await send("POST", "/api/carts", "{}");
  if (r.status !== 201) throw new Error(`POST /api/carts answered ${r.status}: ${JSON.stringify(r.body)}`);
  return r.body;
}

export const addItem = (id: string, sku: string, qty: number) =>
  send("POST", "/api/carts/{id}/items", JSON.stringify({ sku, qty }), { id });

export const patchItem = (id: string, sku: string, body: string) =>
  send("PATCH", "/api/carts/{id}/items/{sku}", body, { id, sku });

export const applyPromo = (id: string, code: string) =>
  send("POST", "/api/carts/{id}/promo", JSON.stringify({ code }), { id });

export async function getCart(id: string): Promise<CartView> {
  const r = await send("GET", "/api/carts/{id}", undefined, { id });
  if (r.status !== 200) throw new Error(`GET /api/carts/${id} answered ${r.status}: ${JSON.stringify(r.body)}`);
  return r.body;
}

/** A new cart holding the given lines, each added once with POST items (each must answer 201). */
export async function cartWith(lines: Line[]): Promise<CartView> {
  const c = await createCart();
  for (const l of lines) {
    const r = await addItem(c.id, l.sku, l.qty);
    if (r.status !== 201) throw new Error(`adding ${l.sku} x${l.qty} answered ${r.status}: ${JSON.stringify(r.body)}`);
  }
  return getCart(c.id);
}

/** Empties a cart the test made (the API has no cart delete), so it holds nothing once the test ends. */
export async function emptyCart(id: string | undefined): Promise<void> {
  if (!id) return;
  const r = await send("GET", "/api/carts/{id}", undefined, { id });
  if (r.status !== 200) return;
  for (const l of r.body.items as Line[]) await send("DELETE", "/api/carts/{id}/items/{sku}", undefined, { id, sku: l.sku });
}
