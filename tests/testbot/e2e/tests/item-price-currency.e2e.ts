// Started from a Skyramp v1.3.56 integration draft (POST /api/items, then GET /api/items/{id}/price?currency=USD)
// and extended to the price endpoint's currency checks.
//
// The deployed exchange-rates service (RATES_URL) is not reachable from the app under test, so any request that
// reaches it is answered 502. A 200 or 400 here therefore also shows that no rate lookup was made.

// Import of required libraries
import { test } from "@playwright/test";
import { SkyrampClient, getBaseUrl, getResponseValue } from "@skyramp/skyramp";
import assert from "assert";

// URL for test requests
const URL_localhost = getBaseUrl("SKYRAMP_TEST_SERVICE_URL_API", "http://localhost:3000");

// An id no product has (products use a serial id).
const MISSING_PRODUCT_ID = "999999999";

type Response = Awaited<ReturnType<SkyrampClient["sendRequest"]>>;

function bodyOf(response: Response): Record<string, unknown> {
    return JSON.parse((response as unknown as { responseBody: string }).responseBody);
}

async function createProduct(client: SkyrampClient, name: string, priceCents: number): Promise<string> {
    // Request Body
    const itemsPostRequestBody = JSON.stringify({
        name: `${name}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        priceCents,
    });

    // Execute Request
    const itemsPostResponse = await client.sendRequest({
        url: URL_localhost,
        path: "/api/items",
        method: "POST",
        body: itemsPostRequestBody,
        headers: { "Content-Type": "application/json" },
    });

    assert.strictEqual(itemsPostResponse.statusCode, 201, "status code");
    const id = getResponseValue(itemsPostResponse, "id");
    assert.notStrictEqual(id, null, "value should not be null");
    assert.strictEqual(getResponseValue(itemsPostResponse, "price_cents"), priceCents, "stored price_cents");
    return String(id);
}

async function getPrice(client: SkyrampClient, id: string, currency?: string): Promise<Response> {
    // Execute Request
    return client.sendRequest({
        url: URL_localhost,
        path: "/api/items/{items}/price",
        method: "GET",
        pathParams: { items: id },
        ...(currency === undefined ? {} : { queryParams: { currency } }),
    });
}

test.describe("GET /api/items/:id/price currency handling", () => {
    test.setTimeout(60000);

    test("refuses a currency that is not a three-letter code with 400 and no price", async () => {
        const client = new SkyrampClient();
        const id = await createProduct(client, "fx-probe", 1234);

        for (const currency of ["EURO", "EU", "E1R", "US$", "U S"]) {
            const response = await getPrice(client, id, currency);
            assert.strictEqual(response.statusCode, 400, `status code for currency=${currency}`);
            const body = bodyOf(response);
            assert.strictEqual(body.error, "currency must be a three-letter code", `error for currency=${currency}`);
            assert.ok(!("price" in body), `no price for currency=${currency}`);
            assert.ok(!("rate" in body), `no rate for currency=${currency}`);
        }
    });

    test("accepts a three-letter code in any letter case", async () => {
        const client = new SkyrampClient();
        const id = await createProduct(client, "fx-probe", 1234);

        for (const currency of ["usd", "Usd", "uSD"]) {
            const response = await getPrice(client, id, currency);
            assert.strictEqual(response.statusCode, 200, `status code for currency=${currency}`);
            assert.deepStrictEqual(bodyOf(response), { currency: "USD", price: 12.34, rate: 1 }, `body for currency=${currency}`);
        }
    });

    test("treats an empty currency as the EUR default", async () => {
        const client = new SkyrampClient();
        const id = await createProduct(client, "fx-probe", 1234);

        const noCurrency = await getPrice(client, id);
        const emptyCurrency = await getPrice(client, id, "");

        assert.notStrictEqual(emptyCurrency.statusCode, 400, "empty currency is not refused");
        assert.strictEqual(emptyCurrency.statusCode, noCurrency.statusCode, "same status as no currency");
        // The rates service is unreachable: both go to it as EUR and get the same kind of error.
        assert.strictEqual(emptyCurrency.statusCode, 502, "empty currency goes to the rates service as EUR");
        assert.match(String(bodyOf(noCurrency).error), /^exchange-rates service not reachable: /);
        assert.match(String(bodyOf(emptyCurrency).error), /^exchange-rates service not reachable: /);
    });

    test("answers USD prices directly in dollars with rate 1", async () => {
        const client = new SkyrampClient();
        for (const [priceCents, price] of [
            [1999, 19.99],
            [0, 0],
            [5, 0.05],
        ]) {
            const id = await createProduct(client, "usd-probe", priceCents);
            const response = await getPrice(client, id, "USD");
            assert.strictEqual(response.statusCode, 200, `status code for priceCents=${priceCents}`);
            assert.deepStrictEqual(bodyOf(response), { currency: "USD", price, rate: 1 }, `body for priceCents=${priceCents}`);
        }
    });

    test("still answers 404 for a missing product when currency is USD", async () => {
        const client = new SkyrampClient();
        for (const currency of ["USD", undefined]) {
            const response = await getPrice(client, MISSING_PRODUCT_ID, currency);
            assert.strictEqual(response.statusCode, 404, `status code for currency=${currency}`);
            assert.deepStrictEqual(bodyOf(response), { error: "no such product" }, `body for currency=${currency}`);
        }
    });
});
