// Requests to the shop API and the inventory service through the Skyramp client, shared by the API tests.
import { SkyrampClient, getBaseUrl } from "@skyramp/skyramp";

export const API_URL = getBaseUrl("SKYRAMP_TEST_SERVICE_URL_API", "http://localhost:3000");
export const INVENTORY_URL = getBaseUrl("SKYRAMP_TEST_SERVICE_URL_INVENTORY", "http://localhost:4000");

export interface Reply {
    status: number;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    body: any;
}

/** Sends one request and returns its status and parsed JSON body. */
export async function send(client: SkyrampClient, url: string, method: string, path: string, body?: unknown): Promise<Reply> {
    const response = await client.sendRequest({
        url,
        path,
        method,
        headers: { "Content-Type": "application/json" },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const text = response.responseBody;
    return { status: response.statusCode as number, body: text ? JSON.parse(text) : null };
}

/** Creates an empty cart and returns its id. */
export async function newCart(client: SkyrampClient): Promise<string> {
    const r = await send(client, API_URL, "POST", "/api/carts", {});
    if (r.status !== 201) throw new Error(`POST /api/carts answered ${r.status}`);
    return r.body.id;
}

/** Adds a line to a cart; returns the reply. */
export const addItem = (client: SkyrampClient, cartId: string, body: unknown) =>
    send(client, API_URL, "POST", `/api/carts/${cartId}/items`, body);

/** The product list the inventory service serves. */
export async function inventoryProducts(client: SkyrampClient): Promise<Record<string, { name: string; price: number }>> {
    const r = await send(client, INVENTORY_URL, "GET", "/products");
    if (r.status !== 200) throw new Error(`inventory GET /products answered ${r.status}`);
    return r.body.products;
}

/** Units of a SKU the inventory service has available. */
export async function available(client: SkyrampClient, sku: string): Promise<number> {
    const r = await send(client, INVENTORY_URL, "GET", `/stock/${sku}`);
    if (r.status !== 200) throw new Error(`inventory GET /stock/${sku} answered ${r.status}`);
    return r.body.available;
}
