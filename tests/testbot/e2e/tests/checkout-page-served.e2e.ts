// Started from a Skyramp integration draft (skyramp generate integration rest, v1.3.52).
// With FEATURE_NEW_CHECKOUT=on the app reports the flag on /health and serves the checkout page with the promo field.
import { test, expect, SkyrampClient, getBaseUrl } from '@skyramp/skyramp';

// URL for test requests
const URL_localhost = getBaseUrl("SKYRAMP_TEST_BASE_URL", "http://localhost:3000");

const header = (headers: { [name: string]: string } | undefined, name: string): string => {
    const entry = Object.entries(headers || {}).find(([key]) => key.toLowerCase() === name);
    return entry ? String(entry[1]) : '';
};

test('app with the new checkout flag serves the checkout page with the promo code field', async () => {
    test.setTimeout(60000);

    // Invocation of Skyramp Client
    const client = new SkyrampClient();

    await test.step('GET /health reports the new checkout as on', async () => {
        const healthGetResponse = await client.sendRequest({
            url: URL_localhost,
            path: "/health",
            method: "GET"
        });
        expect(healthGetResponse.statusCode, 'status code').toBe(200);
        expect(JSON.parse(healthGetResponse.responseBody || '{}')).toEqual({ status: 'ok', newCheckout: true });
    });

    await test.step('GET /checkout answers HTML with the promo input, note, total and Place order button', async () => {
        const checkoutGetResponse = await client.sendRequest({
            url: URL_localhost,
            path: "/checkout",
            method: "GET"
        });
        expect(checkoutGetResponse.statusCode, 'status code').toBe(200);
        expect(header(checkoutGetResponse.responseHeaders, 'content-type')).toContain('text/html');
        const body = checkoutGetResponse.responseBody || '';
        expect(body).toContain('id="promo"');
        expect(body).toContain('id="promo-note"');
        expect(body).toContain('id="total"');
        expect(body).toContain('id="pay"');
        expect(body).toMatch(/<label>Promo code <input id="promo"/);
        expect(body).toMatch(/<button id="pay"[^>]*>Place order<\/button>/);
    });
});
