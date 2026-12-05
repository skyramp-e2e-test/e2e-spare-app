// The API loads the product list from the inventory service at start: these tests start the API image
// (built by docker compose) against an inventory it cannot use, and check the API started as documented.
// They need docker and the compose app (docker compose up --build) running.
import assert from "assert";
import { spawnSync } from "child_process";
import { test } from "@skyramp/skyramp";
import { api } from "../shop-api";

const PROJECT = process.env.COMPOSE_PROJECT_NAME || "skyramp-shop";
const API_IMAGE = `${PROJECT}-api`;
const NETWORK = `${PROJECT}_default`;

/** Starts the API image with the given inventory URL and waits for it to exit on its own (30 s at most). */
function startApi(inventoryUrl: string, network?: string) {
  const args = ["run", "--rm", ...(network ? ["--network", network] : []), "-e", `INVENTORY_URL=${inventoryUrl}`, "-e", "PORT=3000", API_IMAGE];
  const r = spawnSync("docker", args, { encoding: "utf8", timeout: 30000 });
  return { exit: r.status, timedOut: r.error !== undefined, output: `${r.stdout || ""}${r.stderr || ""}` };
}

test.describe("API start-up with the product list from inventory", () => {
  test.setTimeout(60000);

  test("does not start when the inventory service cannot be reached", async () => {
    const r = startApi("http://127.0.0.1:1");
    assert.strictEqual(r.timedOut, false, `the API kept running: ${r.output}`);
    assert.notStrictEqual(r.exit, 0, r.output);
    assert.strictEqual(r.exit, 1, r.output);
    assert.ok(r.output.includes("cannot load products from the inventory service"), r.output);
    assert.ok(r.output.includes("start inventory before the API"), r.output);
    assert.ok(!r.output.includes("listening"), r.output);
  });

  test("does not start when the inventory answers the product list with an error status", async () => {
    // /stock/products is the stock route for an unknown SKU: it answers 404.
    const r = startApi("http://inventory:4000/stock", NETWORK);
    assert.strictEqual(r.timedOut, false, `the API kept running: ${r.output}`);
    assert.notStrictEqual(r.exit, 0, r.output);
    assert.ok(r.output.includes("inventory answered 404"), r.output);
    assert.ok(!r.output.includes("listening"), r.output);
  });

  test("started with docker compose, the API serves carts priced from the loaded list", async () => {
    const health = await api("GET", "/health");
    assert.strictEqual(health.status, 200);
    assert.deepStrictEqual(health.body, { status: "ok" });
    const cart = await api("POST", "/api/carts", {});
    assert.strictEqual(cart.status, 201);
    const add = await api("POST", "/api/carts/{id}/items", { sku: "MUG-1", qty: 1 }, { id: cart.body.id });
    assert.strictEqual(add.status, 201);
    assert.strictEqual(add.body.subtotal, 1200);
    const logs = spawnSync("docker", ["compose", "-p", PROJECT, "logs", "--no-color", "api"], { encoding: "utf8", timeout: 20000 });
    assert.ok(`${logs.stdout}`.includes("shop API listening on 3000 (3 products)"), `${logs.stdout}${logs.stderr}`);
  });
});
