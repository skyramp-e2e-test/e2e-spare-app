// Started from a Skyramp contract draft (skyramp generate contract rest .../api/items/1/price --method GET).
// GET /api/items/:id/price: the currency-code check, the USD answer without a rate call and the rate it reports.
// Expected prices use the seeded products (Widget 1999 cents, Gadget 4500, Doohickey 250) and the
// exchange-rates stand-in's fixed rates (EUR 0.9, GBP 0.8, JPY 150, CAD 1.35).
import { test, SkyrampClient, getBaseUrl } from "@skyramp/skyramp";
import assert from "assert";

// URL for test requests
const URL = getBaseUrl("SKYRAMP_TEST_SERVICE_URL_API", "http://localhost:3000");
const THREE_LETTER_ERROR = { error: "currency must be a three-letter code" };

// The catalog API takes no authentication.
function headers(): Record<string, string> {
    return {};
}

async function getPrice(id: number | string, queryParams?: Record<string, string>) {
    const client = new SkyrampClient();
    const response = await client.sendRequest({
        url: URL,
        path: "/api/items/{id}/price",
        method: "GET",
        headers: headers(),
        pathParams: { id: String(id) },
        ...(queryParams ? { queryParams } : {}),
    });
    return { status: response.statusCode as number, body: JSON.parse(response.responseBody) };
}

// The Skyramp client trims query values, so a padded value is sent through fetch with the exact query string.
async function getPriceRaw(query: string) {
    const response = await fetch(URL.replace(/\/$/, "") + "/api/items/1/price?" + query, { headers: headers() });
    return { status: response.status, body: await response.json() };
}

test("a currency that is not three letters is refused with 400", async () => {
    for (const currency of ["EURO", "EU", "123", "E1R", "E"]) {
        const { status, body } = await getPrice(1, { currency });
        assert.strictEqual(status, 400, `status for currency=${currency}`);
        assert.deepStrictEqual(body, THREE_LETTER_ERROR, `body for currency=${currency}`);
        assert.ok(!("price" in body), `no price for currency=${currency}`);
    }
});

test("a currency holding three letters plus anything else is refused with 400", async () => {
    for (const query of ["currency=%20EUR", "currency=EUR%0A", "currency=EUR&currency=GBP", "currency=US%24"]) {
        const { status, body } = await getPriceRaw(query);
        assert.strictEqual(status, 400, `status for ${query}`);
        assert.deepStrictEqual(body, THREE_LETTER_ERROR, `body for ${query}`);
    }
});

test("a lower or mixed case currency code is accepted and normalised to upper case", async () => {
    const expected = { currency: "EUR", price: 17.99, rate: 0.9 };
    for (const currency of ["eur", "EuR", "EUR"]) {
        const { status, body } = await getPrice(1, { currency });
        assert.strictEqual(status, 200, `status for currency=${currency}`);
        assert.deepStrictEqual(body, expected, `body for currency=${currency}`);
    }
});

test("with no currency or an empty one the price is given in EUR", async () => {
    const eur = await getPrice(1, { currency: "EUR" });
    const none = await getPrice(1);
    const empty = await getPriceRaw("currency=");
    for (const [label, r] of [["no currency", none], ["empty currency", empty]] as const) {
        assert.strictEqual(r.status, 200, `status with ${label}`);
        assert.deepStrictEqual(r.body, { currency: "EUR", price: 17.99, rate: 0.9 }, `body with ${label}`);
        assert.deepStrictEqual(r.body, eur.body, `${label} matches currency=EUR`);
    }
});

test("a product that does not exist is answered 404 no such product", async () => {
    for (const currency of ["EUR", "EURO"]) {
        const { status, body } = await getPrice(999999, { currency });
        assert.strictEqual(status, 404, `status for currency=${currency}`);
        assert.deepStrictEqual(body, { error: "no such product" }, `body for currency=${currency}`);
    }
});

test("a USD price is the stored price in dollars with rate 1", async () => {
    const client = new SkyrampClient();
    const name = "UsdCase-" + Date.now() + "-" + Math.random().toString(36).slice(2, 8);
    const created = await client.sendRequest({
        url: URL,
        path: "/api/items",
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ name, priceCents: 1999 }),
    });
    assert.strictEqual(created.statusCode, 201, "create status");
    const product = JSON.parse(created.responseBody);
    assert.strictEqual(product.name, name);
    assert.strictEqual(product.price_cents, 1999);

    for (const currency of ["USD", "usd"]) {
        const { status, body } = await getPrice(product.id, { currency });
        assert.strictEqual(status, 200, `status for currency=${currency}`);
        assert.deepStrictEqual(body, { currency: "USD", price: 19.99, rate: 1 }, `body for currency=${currency}`);
    }

    const list = await client.sendRequest({ url: URL, path: "/api/items", method: "GET", headers: headers() });
    const doohickey = JSON.parse(list.responseBody).items.find((i: { name: string }) => i.name === "Doohickey");
    assert.ok(doohickey, "seeded Doohickey is listed");
    const { status, body } = await getPrice(doohickey.id, { currency: "USD" });
    assert.strictEqual(status, 200, "Doohickey status");
    assert.deepStrictEqual(body, { currency: "USD", price: 2.5, rate: 1 }, "Doohickey body");
});

test("a converted price reports the rate it was converted with", async () => {
    const cases = [
        { id: 1, cents: 1999, currency: "EUR", price: 17.99, rate: 0.9 },
        { id: 1, cents: 1999, currency: "GBP", price: 15.99, rate: 0.8 },
        { id: 1, cents: 1999, currency: "JPY", price: 2998.5, rate: 150 },
        { id: 2, cents: 4500, currency: "CAD", price: 60.75, rate: 1.35 },
    ];
    for (const c of cases) {
        const { status, body } = await getPrice(c.id, { currency: c.currency });
        assert.strictEqual(status, 200, `status for ${c.currency}`);
        assert.deepStrictEqual(body, { currency: c.currency, price: c.price, rate: c.rate }, `body for ${c.currency}`);
        assert.strictEqual(body.price, Math.round(c.cents * body.rate) / 100, `price agrees with rate for ${c.currency}`);
    }
});
