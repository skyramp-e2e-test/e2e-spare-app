// Calls to the shop API and the inventory service through the Skyramp client, shared by the shop's e2e tests.
import { SkyrampClient, getBaseUrl } from '@skyramp/skyramp';

export const API_URL: string = getBaseUrl('SKYRAMP_TEST_SERVICE_URL_API', 'http://localhost:3000');
export const INVENTORY_URL: string = getBaseUrl('SKYRAMP_TEST_SERVICE_URL_INVENTORY', 'http://localhost:4000');

export interface Reply {
    status: number;
    body: any;
}

/** Sends one request and returns its status and its JSON body (null when the body is not JSON). */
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
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        ...(pathParams ? { pathParams } : {}),
    });
    let parsed: any = null;
    try {
        parsed = JSON.parse(response.responseBody);
    } catch {
        parsed = null;
    }
    return { status: response.statusCode, body: parsed };
}

/** The available stock of a product, read from the inventory service. */
export async function available(client: SkyrampClient, sku: string): Promise<number> {
    const r = await send(client, INVENTORY_URL, 'GET', '/stock/{sku}', undefined, { sku });
    if (r.status !== 200) throw new Error(`GET /stock/${sku} answered ${r.status}`);
    return r.body.available;
}
