// Contract test for GET /api/items/{id}/price while the exchange-rates service is stopped:
// USD needs no rate and is still answered; other currencies answer 502.
// Started from a Skyramp contract test draft (skyramp generate contract rest, GET /api/items/{id}/price).
// It stops the "rates" service of the compose project the app runs in, and starts it again when it ends.
import { test, expect } from "@playwright/test";
import { SkyrampClient } from "@skyramp/skyramp";
import { execFileSync } from "child_process";
import * as path from "path";
import { getPrice, seedWidgetId } from "../support/catalog-api";

const REPO = path.resolve(__dirname, "../../../..");
const PROJECT = process.env.COMPOSE_PROJECT_NAME || "skyramp-sut";

function rates(action: "stop" | "start") {
  execFileSync(
    "docker",
    ["compose", "-p", PROJECT, "-f", "docker-compose.yml", "-f", ".skyramp/sut/docker-compose.mock-rates.yml", action, "rates"],
    { cwd: REPO, stdio: "pipe" },
  );
}

test("USD is answered without the exchange-rates service, while EUR answers 502", async () => {
  test.setTimeout(90_000);
  const client = new SkyrampClient();
  const id = await seedWidgetId(client);
  rates("stop");
  try {
    const usd = await getPrice(client, id, { currency: "USD" });
    expect(usd.statusCode).toBe(200);
    expect(usd.body).toEqual({ currency: "USD", price: 10, rate: 1 });

    const eur = await getPrice(client, id, { currency: "EUR" });
    expect(eur.statusCode).toBe(502);
    expect(Object.keys(eur.body)).toEqual(["error"]);
    expect(eur.body.error.startsWith("exchange-rates service not reachable")).toBe(true);
  } finally {
    rates("start");
    await expect
      .poll(async () => (await getPrice(client, id, { currency: "EUR" })).statusCode, { timeout: 60_000 })
      .toBe(200);
  }
});
