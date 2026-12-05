// Requests to the shop API and the inventory service shared by the cart and checkout tests.
import { SkyrampClient, getBaseUrl } from "@skyramp/skyramp";
import assert from "assert";

export const API_URL = getBaseUrl("SKYRAMP_TEST_SERVICE_URL_API", "http://localhost:3000");
export const INVENTORY_URL = getBaseUrl("SKYRAMP_TEST_SERVICE_URL_INVENTORY", "http://localhost:4000");

export type Line = { sku: string; qty: number };
export type Reply = { status: number; body: any };

export const client = new SkyrampClient();

export async function send(
    method: string,
    path: string,
    body?: unknown,
    pathParams?: Record<string, string>,
    url: string = API_URL,
): Promise<Reply> {
    const response: any = await client.sendRequest({
        url,
        path,
        method,
        ...(body === undefined ? {} : { body: typeof body === "string" ? body : JSON.stringify(body) }),
        ...(pathParams ? { pathParams } : {}),
    });
    const raw = response.responseBody;
    let parsed: any = null;
    try {
        parsed = raw ? JSON.parse(raw) : null;
    } catch {
        parsed = raw;
    }
    return { status: response.statusCode, body: parsed };
}

/** POST /api/carts; returns the new cart's id. */
export async function createCart(): Promise<string> {
    const r = await send("POST", "/api/carts", "{}");
    assert.strictEqual(r.status, 201, "create cart status");
    const id = r.body.id;
    assert.ok(id !== null && id !== undefined, "cart id");
    return String(id);
}

export async function addItem(cartId: string, sku: string, qty: number): Promise<Reply> {
    return send("POST", "/api/carts/{carts}/items", { sku, qty }, { carts: cartId });
}

export async function setQty(cartId: string, sku: string, body: unknown): Promise<Reply> {
    return send("PATCH", "/api/carts/{carts}/items/{items}", body, { carts: cartId, items: sku });
}

export async function getCart(cartId: string): Promise<Reply> {
    return send("GET", "/api/carts/{carts}", undefined, { carts: cartId });
}

export async function getItems(cartId: string): Promise<Line[]> {
    const r = await getCart(cartId);
    assert.strictEqual(r.status, 200, "get cart status");
    return r.body.items;
}

/** GET {inventory}/stock/:sku; returns the units available. */
export async function stockOf(sku: string): Promise<number> {
    const r = await send("GET", "/stock/{sku}", undefined, { sku }, INVENTORY_URL);
    assert.strictEqual(r.status, 200, `stock of ${sku}`);
    return Number(r.body.available);
}
