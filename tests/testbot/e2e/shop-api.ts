// Requests to the shop API and its inventory service, shared by the shop API tests.
import { SkyrampClient, getBaseUrl, getResponseValue } from '@skyramp/skyramp';

// URLs for test requests
export const URL_API = getBaseUrl('SKYRAMP_TEST_SERVICE_URL_API', 'http://localhost:3000');
export const URL_INVENTORY = getBaseUrl('SKYRAMP_TEST_SERVICE_URL_INVENTORY', 'http://localhost:4000');

export type Line = { sku: string; qty: number };
export type Reply = { status: number; body: any };

const client = new SkyrampClient();

// Sends one request; `body` undefined sends no body at all.
export async function send(
    method: string,
    path: string,
    pathParams: Record<string, string> = {},
    body?: unknown,
    url: string = URL_API,
): Promise<Reply> {
    const response = await client.sendRequest({
        url,
        path,
        method,
        pathParams,
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    let parsed: any = null;
    try {
        parsed = JSON.parse(response.responseBody);
    } catch {
        parsed = response.responseBody;
    }
    return { status: response.statusCode, body: parsed };
}

export async function createCart(): Promise<string> {
    const response = await client.sendRequest({ url: URL_API, path: '/api/carts', method: 'POST', body: '{}' });
    if (response.statusCode !== 201) throw new Error(`POST /api/carts answered ${response.statusCode}`);
    return String(getResponseValue(response, 'id'));
}

export const addItem = (cartId: string, sku: string, qty: unknown) =>
    send('POST', '/api/carts/{cart_id}/items', { cart_id: cartId }, { sku, qty });

export const patchItem = (cartId: string, sku: string, body?: unknown) =>
    send('PATCH', '/api/carts/{cart_id}/items/{sku}', { cart_id: cartId, sku }, body);

export const getCart = (cartId: string) => send('GET', '/api/carts/{cart_id}', { cart_id: cartId });

// A new cart holding the given lines, each added with POST /api/carts/:id/items.
export async function cartWith(lines: Line[]): Promise<string> {
    const cartId = await createCart();
    for (const line of lines) {
        const r = await addItem(cartId, line.sku, line.qty);
        if (r.status !== 201) throw new Error(`adding ${line.sku} x${line.qty} answered ${r.status}: ${JSON.stringify(r.body)}`);
    }
    return cartId;
}

export async function stock(sku: string): Promise<number> {
    const r = await send('GET', '/stock/{sku}', { sku }, undefined, URL_INVENTORY);
    if (r.status !== 200) throw new Error(`GET /stock/${sku} answered ${r.status}`);
    return r.body.available;
}
