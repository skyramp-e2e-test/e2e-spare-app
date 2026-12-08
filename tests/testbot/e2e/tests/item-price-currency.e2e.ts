// Started from a Skyramp integration draft (skyramp generate integration rest, v1.3.56).
// GET /api/items/:id/price: the currency code check, USD without a rate call, and the 502 when the
// exchange-rates service cannot be reached.

// Import of required libraries
import { test, SkyrampClient, getBaseUrl, getResponseValue } from '@skyramp/skyramp';
import assert from 'assert';

// URL for test requests
const URL_localhost = getBaseUrl("SKYRAMP_TEST_SERVICE_URL_API", "http://localhost:3000");

const THREE_LETTER_ERROR = 'currency must be a three-letter code';

// Creates a product through POST /api/items and returns its id. The API has no delete route for products,
// so the product stays in the catalog (name "price-probe").
async function createProduct(client: SkyrampClient, priceCents: number) {
    // Request Body
    const itemsPostRequestBody = JSON.stringify({ name: "price-probe", priceCents });

    // Execute Request
    const itemsPostResponse = await client.sendRequest({
        url: URL_localhost,
        path: "/api/items",
        method: "POST",
        body: itemsPostRequestBody
    });

    assert.strictEqual(itemsPostResponse.statusCode, 201, 'status code');
    const id = getResponseValue(itemsPostResponse, "id");
    assert.notStrictEqual(id, null, 'value should not be null');
    assert.strictEqual(getResponseValue(itemsPostResponse, "price_cents"), priceCents);
    return id;
}

async function getPrice(client: SkyrampClient, id: unknown, currency?: string) {
    const response = await client.sendRequest({
        url: URL_localhost,
        path: "/api/items/{items}/price",
        method: "GET",
        pathParams: { "items": id as string },
        ...(currency === undefined ? {} : { queryParams: { currency } })
    });
    return { statusCode: response.statusCode, body: JSON.parse(response.responseBody) };
}

test.describe('GET /api/items/:id/price currency', () => {
    test.setTimeout(60000);

    test('refuses a two-letter currency with 400', async () => {
        const client = new SkyrampClient();
        const id = await createProduct(client, 1234);
        const res = await getPrice(client, id, 'EU');
        assert.strictEqual(res.statusCode, 400, 'status code');
        assert.deepStrictEqual(res.body, { error: THREE_LETTER_ERROR });
        assert.strictEqual('price' in res.body, false, 'no price in the body');
    });

    test('refuses a four-letter currency with 400, before asking the exchange-rates service', async () => {
        const client = new SkyrampClient();
        const id = await createProduct(client, 1234);
        const res = await getPrice(client, id, 'EURO');
        // 400, not the 502 an attempted rate call would give here
        assert.strictEqual(res.statusCode, 400, 'status code');
        assert.deepStrictEqual(res.body, { error: THREE_LETTER_ERROR });
    });

    for (const currency of ['123', 'E1R', '$$$', ' EU']) {
        test(`refuses the three-character currency ${JSON.stringify(currency)} with 400`, async () => {
            const client = new SkyrampClient();
            const id = await createProduct(client, 1234);
            const res = await getPrice(client, id, currency);
            assert.strictEqual(res.statusCode, 400, 'status code');
            assert.deepStrictEqual(res.body, { error: THREE_LETTER_ERROR });
        });
    }

    test('accepts a three-letter code in any case', async () => {
        const client = new SkyrampClient();
        const id = await createProduct(client, 1234);
        const upper = await getPrice(client, id, 'USD');
        assert.strictEqual(upper.statusCode, 200, 'status code');
        for (const currency of ['usd', 'UsD']) {
            const res = await getPrice(client, id, currency);
            assert.strictEqual(res.statusCode, 200, `status code for ${currency}`);
            assert.strictEqual(res.body.currency, 'USD', `currency for ${currency}`);
            assert.deepStrictEqual(res.body, upper.body, `answer for ${currency} matches USD`);
        }
    });

    test('asks for EUR when no currency is given, and answers 502 when the exchange-rates service is unreachable', async () => {
        const client = new SkyrampClient();
        const id = await createProduct(client, 1234);
        for (const currency of [undefined, '']) {
            const res = await getPrice(client, id, currency);
            assert.notStrictEqual(res.statusCode, 400, `not refused (currency=${JSON.stringify(currency)})`);
            assert.strictEqual(res.statusCode, 502, `status code (currency=${JSON.stringify(currency)})`);
            assert.match(res.body.error, /^exchange-rates service not reachable/);
        }
    });

    test('answers a USD price from the stored price with rate 1, without the exchange-rates service', async () => {
        const client = new SkyrampClient();
        const id = await createProduct(client, 1234);
        const res = await getPrice(client, id, 'USD');
        assert.strictEqual(res.statusCode, 200, 'status code');
        assert.deepStrictEqual(res.body, { currency: 'USD', price: 12.34, rate: 1 });
    });

    test('answers USD prices of 0, 1 and 1999 cents in dollars', async () => {
        const client = new SkyrampClient();
        for (const [priceCents, price] of [[0, 0], [1, 0.01], [1999, 19.99]]) {
            const id = await createProduct(client, priceCents);
            const res = await getPrice(client, id, 'USD');
            assert.strictEqual(res.statusCode, 200, `status code for ${priceCents} cents`);
            assert.deepStrictEqual(res.body, { currency: 'USD', price, rate: 1 }, `answer for ${priceCents} cents`);
        }
    });

    test('answers 404 for a product that does not exist, in USD as in EUR', async () => {
        const client = new SkyrampClient();
        const usd = await getPrice(client, 999999, 'USD');
        const eur = await getPrice(client, 999999, 'EUR');
        assert.strictEqual(usd.statusCode, 404, 'status code for USD');
        assert.deepStrictEqual(usd.body, { error: 'no such product' });
        assert.strictEqual(eur.statusCode, 404, 'status code for EUR');
        assert.deepStrictEqual(eur.body, { error: 'no such product' });
    });

    test('answers 502 for a valid non-USD currency when the exchange-rates service cannot be reached', async () => {
        const client = new SkyrampClient();
        const id = await createProduct(client, 1234);
        for (const currency of ['EUR', 'gbp']) {
            const res = await getPrice(client, id, currency);
            assert.strictEqual(res.statusCode, 502, `status code for ${currency}`);
            assert.match(res.body.error, /^exchange-rates service not reachable: /, `error for ${currency}`);
            assert.strictEqual('price' in res.body, false, `no price for ${currency}`);
        }
    });
});
