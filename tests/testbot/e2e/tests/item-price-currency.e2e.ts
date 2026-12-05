// Started from a Skyramp v1.3.56 integration draft (POST /api/items, then GET /api/items/{id}/price).
// Covers GET /api/items/:id/price and its currency code check. The exchange-rates service is
// not reachable from this app, so any request that calls it answers 502.

// Import of required libraries
const { test, SkyrampClient, getBaseUrl, getResponseValue, uniqueSuffix } = require('@skyramp/skyramp');
const assert = require('assert');

// URL for test requests
const URL_localhost = getBaseUrl("SKYRAMP_TEST_SERVICE_URL_API", "http://localhost:3000");

const THREE_LETTER_ERROR = { error: "currency must be a three-letter code" };
const RATES_ERROR_PREFIX = "exchange-rates service not reachable";

// The API has no route to delete a product: the products these tests make stay, named "Testbot price ...".
async function createProduct(client, name, priceCents) {
    const body = priceCents === undefined ? { name } : { name, priceCents };
    const itemsPostResponse = await client.sendRequest({
        url: URL_localhost,
        path: "/api/items",
        method: "POST",
        body: JSON.stringify(body),
        dataOverride: { "name": uniqueSuffix(name) }
    });
    assert.strictEqual(itemsPostResponse.statusCode, 201, 'status code');
    assert.notStrictEqual(getResponseValue(itemsPostResponse, "id"), null, 'value should not be null');
    return JSON.parse(itemsPostResponse.responseBody);
}

async function getPrice(client, id, queryParams) {
    const priceGetResponse = await client.sendRequest({
        url: URL_localhost,
        path: "/api/items/{items}/price",
        method: "GET",
        pathParams: { "items": id },
        queryParams
    });
    let body = null;
    try { body = JSON.parse(priceGetResponse.responseBody); } catch { body = priceGetResponse.responseBody; }
    return { status: priceGetResponse.statusCode, body };
}

async function listedProduct(client, id) {
    const itemsGetResponse = await client.sendRequest({ url: URL_localhost, path: "/api/items", method: "GET" });
    assert.strictEqual(itemsGetResponse.statusCode, 200, 'status code');
    return JSON.parse(itemsGetResponse.responseBody).items.find((p) => p.id === id);
}

test('a currency that is not three letters is refused with 400 and the product is unchanged', async ({ request }) => {
    test.setTimeout(60000);
    const client = new SkyrampClient();
    const product = await createProduct(client, "Testbot price malformed", 1234);
    const before = await listedProduct(client, product.id);
    assert.deepStrictEqual(before, { id: product.id, name: product.name, price_cents: 1234 });

    for (const currency of ["EURO", "EU", "E1R", "123", "US$", "E", "USDX", "U-D", "€UR"]) {
        const { status, body } = await getPrice(client, product.id, { "currency": currency });
        assert.strictEqual(status, 400, `status code for currency=${JSON.stringify(currency)}`);
        assert.deepStrictEqual(body, THREE_LETTER_ERROR, `body for currency=${JSON.stringify(currency)}`);
    }

    // The Skyramp client trims query values, so values with spaces go out exactly as encoded here.
    for (const encoded of ["U%20D", "%20USD", "USD%20"]) {
        const response = await request.get(`${URL_localhost}/api/items/${product.id}/price?currency=${encoded}`);
        assert.strictEqual(response.status(), 400, `status code for currency=${encoded}`);
        assert.deepStrictEqual(await response.json(), THREE_LETTER_ERROR, `body for currency=${encoded}`);
    }

    assert.deepStrictEqual(await listedProduct(client, product.id), before);
});

test('a currency given more than once or as an object is refused as not a three-letter code', async () => {
    test.setTimeout(60000);
    const client = new SkyrampClient();
    const product = await createProduct(client, "Testbot price repeated", 1999);

    const repeated = await getPrice(client, product.id, { "currency": ["USD", "EUR"] });
    assert.strictEqual(repeated.status, 400, 'status code for currency=USD&currency=EUR');
    assert.deepStrictEqual(repeated.body, THREE_LETTER_ERROR);

    const keyed = await getPrice(client, product.id, { "currency[a]": "USD" });
    assert.strictEqual(keyed.status, 400, 'status code for currency[a]=USD');
    assert.deepStrictEqual(keyed.body, THREE_LETTER_ERROR);
});

test('a three-letter code in lower or mixed case is answered as the upper-case code', async () => {
    test.setTimeout(60000);
    const client = new SkyrampClient();
    const product = await createProduct(client, "Testbot price case", 1234);
    const expected = { currency: "USD", price: 12.34, rate: 1 };

    const upper = await getPrice(client, product.id, { "currency": "USD" });
    assert.strictEqual(upper.status, 200, 'status code for currency=USD');
    assert.deepStrictEqual(upper.body, expected);

    for (const currency of ["usd", "UsD"]) {
        const { status, body } = await getPrice(client, product.id, { "currency": currency });
        assert.strictEqual(status, 200, `status code for currency=${currency}`);
        assert.deepStrictEqual(body, expected, `body for currency=${currency}`);
    }

    const cheap = await createProduct(client, "Testbot price lower", 250);
    const cheapLower = await getPrice(client, cheap.id, { "currency": "usd" });
    const cheapUpper = await getPrice(client, cheap.id, { "currency": "USD" });
    assert.strictEqual(cheapLower.status, 200);
    assert.strictEqual(cheapUpper.status, 200);
    assert.deepStrictEqual(cheapLower.body, { currency: "USD", price: 2.5, rate: 1 });
    assert.deepStrictEqual(cheapUpper.body, cheapLower.body);
});

test('a missing or empty currency still means EUR and is not refused', async () => {
    test.setTimeout(60000);
    const client = new SkyrampClient();
    const product = await createProduct(client, "Testbot price default", 1234);

    const eur = await getPrice(client, product.id, { "currency": "EUR" });
    const missing = await getPrice(client, product.id, undefined);
    const empty = await getPrice(client, product.id, { "currency": "" });

    for (const [label, answer] of [["currency=EUR", eur], ["no currency", missing], ["currency=", empty]]) {
        assert.strictEqual(answer.status, 502, `status code for ${label}`);
        assert.ok(typeof answer.body.error === "string" && answer.body.error.startsWith(RATES_ERROR_PREFIX),
            `${label} answered ${JSON.stringify(answer.body)}`);
    }
});

test('an unknown product is answered 404 whatever the currency', async () => {
    test.setTimeout(60000);
    const client = new SkyrampClient();
    for (const currency of ["USD", "EURO"]) {
        const { status, body } = await getPrice(client, 999999999, { "currency": currency });
        assert.strictEqual(status, 404, `status code for currency=${currency}`);
        assert.deepStrictEqual(body, { error: "no such product" });
    }
});

test('USD is answered from the stored price with rate 1 without the exchange-rates service', async () => {
    test.setTimeout(60000);
    const client = new SkyrampClient();
    for (const [priceCents, price] of [[1999, 19.99], [1000, 10]]) {
        const product = await createProduct(client, "Testbot price usd", priceCents);
        const { status, body } = await getPrice(client, product.id, { "currency": "USD" });
        assert.strictEqual(status, 200, `status code for priceCents ${priceCents}`);
        assert.deepStrictEqual(body, { currency: "USD", price, rate: 1 });
    }
});

test('USD on a product with no price set answers price 0', async () => {
    test.setTimeout(60000);
    const client = new SkyrampClient();
    const product = await createProduct(client, "Testbot price zero");
    assert.strictEqual(product.price_cents, 0);
    const { status, body } = await getPrice(client, product.id, { "currency": "USD" });
    assert.strictEqual(status, 200, 'status code');
    assert.deepStrictEqual(body, { currency: "USD", price: 0, rate: 1 });
});

test('the USD price agrees with the stored price listed by GET /api/items', async () => {
    test.setTimeout(60000);
    const client = new SkyrampClient();
    const product = await createProduct(client, "Testbot price listed", 4321);
    const listed = await listedProduct(client, product.id);
    assert.strictEqual(listed.price_cents, 4321);
    const { status, body } = await getPrice(client, product.id, { "currency": "USD" });
    assert.strictEqual(status, 200, 'status code');
    assert.strictEqual(body.currency, "USD");
    assert.strictEqual(body.rate, 1);
    assert.strictEqual(body.price, listed.price_cents / 100);
    assert.strictEqual(Math.round(body.price * 100), listed.price_cents);
});

test('a valid non-USD code answers 502 when the exchange-rates service is unreachable', async () => {
    test.setTimeout(60000);
    const client = new SkyrampClient();
    const product = await createProduct(client, "Testbot price rates down", 1234);
    for (const currency of ["EUR", "gbp"]) {
        const { status, body } = await getPrice(client, product.id, { "currency": currency });
        assert.strictEqual(status, 502, `status code for currency=${currency}`);
        assert.strictEqual(Object.keys(body).join(), "error", `body for currency=${currency}`);
        assert.ok(body.error.startsWith(RATES_ERROR_PREFIX + ": "), `currency=${currency} answered ${body.error}`);
    }
});
