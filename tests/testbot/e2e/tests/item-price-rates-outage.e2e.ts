// Started from a Skyramp integration draft (skyramp generate integration rest --trace ...).
// GET /api/items/:id/price while the exchange-rates service is down: USD needs no rate call, others answer 502.
// Stops and restarts the rates container of the docker compose app (.skyramp/sut/setup.sh); other tests that
// price in a non-USD currency fail while it is down, so run this file on its own.
import { test, SkyrampClient, getBaseUrl } from "@skyramp/skyramp";
import { expect } from "@playwright/test";
import assert from "assert";
import { execFileSync } from "child_process";
import path from "path";

// URL for test requests
const URL_localhost = getBaseUrl("SKYRAMP_TEST_SERVICE_URL_API", "http://localhost:3000");
const RATES_URL = getBaseUrl("SKYRAMP_TEST_SERVICE_URL_RATES", "http://localhost:4000");
const REPO_ROOT = path.resolve(__dirname, "../../../..");

function rates(action: "stop" | "start") {
    execFileSync("docker", ["compose", "-p", process.env.COMPOSE_PROJECT_NAME || "skyramp-catalog",
        "-f", "docker-compose.yml", "-f", ".skyramp/sut/docker-compose.mock-rates.yml", action, "rates"],
    { cwd: REPO_ROOT, stdio: "inherit" });
}

async function startRatesAndWait() {
    rates("start");
    await expect.poll(async () => {
        try {
            return (await fetch(RATES_URL.replace(/\/$/, "") + "/health")).status;
        } catch {
            return 0;
        }
    }, { timeout: 30000 }).toBe(200);
}

async function getPrice(currency: string) {
    const client = new SkyrampClient();
    const response = await client.sendRequest({
        url: URL_localhost,
        path: "/api/items/{items}/price",
        method: "GET",
        pathParams: { items: "1" },
        queryParams: { currency },
    });
    return { status: response.statusCode as number, body: JSON.parse(response.responseBody) };
}

test.describe("price while the exchange-rates service is down", () => {
    test.beforeAll(() => rates("stop"));
    test.afterAll(async () => { await startRatesAndWait(); });

    test("a USD price is answered without the exchange-rates service", async () => {
        test.setTimeout(60000);
        const usd = await getPrice("USD");
        assert.strictEqual(usd.status, 200, "USD status");
        assert.deepStrictEqual(usd.body, { currency: "USD", price: 19.99, rate: 1 }, "USD body");
    });

    test("a non-USD price answers 502 while the service is down and converts again once it is back", async () => {
        test.setTimeout(60000);
        const down = await getPrice("EUR");
        assert.strictEqual(down.status, 502, "EUR status while rates is down");
        assert.ok(String(down.body.error).startsWith("exchange-rates service not reachable"), `EUR error: ${down.body.error}`);
        assert.ok(!("price" in down.body), "no price while rates is down");

        await startRatesAndWait();
        const up = await getPrice("EUR");
        assert.strictEqual(up.status, 200, "EUR status once rates is back");
        assert.deepStrictEqual(up.body, { currency: "EUR", price: 17.99, rate: 0.9 }, "EUR body once rates is back");
    });
});
