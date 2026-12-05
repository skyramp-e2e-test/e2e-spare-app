// How the API starts: it loads the product list from the inventory service first, and refuses to serve without it.
// The process-start tests run `node src/server.js` from the repository root, so the root's dependencies must be
// installed (npm install at the repository root).
import { test } from "@skyramp/skyramp";
import assert from "assert";
import { execFileSync, spawn } from "child_process";
import path from "path";
import { API_URL, addItem, api, newCart } from "../support/shop-api";

const REPO_ROOT = path.resolve(__dirname, "../../../..");
const PORT = "3999";

/** Starts the API with the given inventory URL and waits up to 10s for it to exit. */
function startApi(inventoryUrl: string): Promise<{ code: number | null; stderr: string; exited: boolean }> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ["src/server.js"], {
      cwd: REPO_ROOT,
      env: { ...process.env, PORT, INVENTORY_URL: inventoryUrl },
    });
    let stderr = "";
    child.stderr.on("data", (d) => (stderr += d));
    const timer = setTimeout(() => {
      child.kill();
      resolve({ code: null, stderr, exited: false });
    }, 10000);
    child.on("exit", (code) => {
      clearTimeout(timer);
      resolve({ code, stderr, exited: true });
    });
  });
}

async function listens(port: string): Promise<boolean> {
  try {
    await fetch(`http://127.0.0.1:${port}/health`);
    return true;
  } catch {
    return false;
  }
}

test.describe("API start", () => {
  test("the API exits without serving when nothing answers at the inventory URL", async () => {
    const r = await startApi("http://127.0.0.1:4999");
    assert.strictEqual(r.exited, true, "the API exits within 10s");
    assert.notStrictEqual(r.code, 0);
    assert.match(r.stderr, /cannot load products from the inventory service/);
    assert.strictEqual(await listens(PORT), false);
  });

  test("the API exits without serving when the inventory URL answers 404 for /products", async () => {
    const r = await startApi(API_URL);
    assert.strictEqual(r.exited, true, "the API exits within 10s");
    assert.notStrictEqual(r.code, 0);
    assert.match(r.stderr, /cannot load products from the inventory service/);
    assert.match(r.stderr, /start inventory before the API/);
    assert.strictEqual(await listens(PORT), false);
  });

  test("started with docker compose, the API is running and prices carts from inventory", async () => {
    const health = await api("GET", "/health");
    assert.strictEqual(health.status, 200);
    const id = await newCart();
    const mug = await addItem(id, { sku: "MUG-1", qty: 1 });
    assert.strictEqual(mug.status, 201);
    assert.strictEqual(mug.body.subtotal, 1200);
    const project = process.env.COMPOSE_PROJECT_NAME || "skyramp-shop";
    const running = execFileSync(
      "docker",
      ["compose", "-p", project, "-f", "docker-compose.yml", "ps", "--status", "running", "--services"],
      { cwd: REPO_ROOT, encoding: "utf8" },
    );
    assert.ok(running.split("\n").includes("api"), `api container running; running services: ${running}`);
  });
});
