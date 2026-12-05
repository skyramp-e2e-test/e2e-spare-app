// The API loads its product list from inventory at start: without it, it exits instead of serving.
// Started from a Skyramp contract draft (GET /health). The start-up checks run the built API image with docker,
// next to the app docker compose brings up (project skyramp-shop).
import { execFileSync, spawnSync } from "child_process";
import { test, expect } from "@playwright/test";
import { API_URL, addItem, createCart, send } from "../support/shop-api";

const PROJECT = process.env.SHOP_COMPOSE_PROJECT || "skyramp-shop";
const IMAGE = `${PROJECT}-api:latest`;
const NETWORK = `${PROJECT}_default`;
const docker = (...args: string[]) => execFileSync("docker", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
// docker logs replays the container's stdout and stderr on its own stdout and stderr: read both.
const dockerLogs = (name: string) => {
  const logs = spawnSync("docker", ["logs", name], { encoding: "utf8" });
  return logs.stdout + logs.stderr;
};

// Starts the API image detached, waits for it to stop, and returns its exit code, how long it ran and its logs.
function startApi(prefix: string, env: Record<string, string>, network?: string) {
  const name = `${prefix}-${process.pid}-${Date.now()}`;
  const args = ["run", "-d", "--name", name];
  if (network) args.push("--network", network);
  for (const [key, value] of Object.entries(env)) args.push("-e", `${key}=${value}`);
  try {
    docker(...args, IMAGE);
    const started = Date.now();
    const exitCode = Number(docker("wait", name).trim());
    return { exitCode, seconds: (Date.now() - started) / 1000, logs: dockerLogs(name) };
  } finally {
    try { docker("rm", "-f", name); } catch { /* already gone */ }
  }
}

test("the API exits when inventory cannot be reached at start", async () => {
  test.setTimeout(30000);
  const run = startApi("api-noinv", { INVENTORY_URL: "http://127.0.0.1:1", PORT: "3000" });
  expect(run.exitCode).toBe(1);
  expect(run.seconds).toBeLessThan(10);
  expect(run.logs).toContain("cannot load products from the inventory service");
  expect(run.logs).toContain("start inventory before the API");
  expect(run.logs).not.toContain("shop API listening");
});

test("the API exits when inventory answers /products with an error status", async () => {
  test.setTimeout(30000);
  const run = startApi("api-inv404", { INVENTORY_URL: "http://inventory:4000/nope", PORT: "3000" }, NETWORK);
  expect(run.exitCode).toBe(1);
  expect(run.logs).toContain("inventory answered 404");
  expect(run.logs).toContain("start inventory before the API");
  expect(run.logs).not.toContain("shop API listening");
});

test("the API exits when the inventory host does not resolve", async () => {
  test.setTimeout(30000);
  const run = startApi("api-nohost", { INVENTORY_URL: "http://nosuchhost:4000" }, NETWORK);
  expect(run.exitCode).toBe(1);
  expect(run.logs).toContain("cannot load products from the inventory service");
  expect(run.logs).toContain("start inventory before the API");
});

test("with inventory running the API starts and serves the products it loaded", async () => {
  const health = await send(API_URL, "GET", "/health");
  expect(health.status).toBe(200);
  expect(health.body).toEqual({ status: "ok" });
  const logs = execFileSync("docker", ["compose", "-p", PROJECT, "logs", "--no-color", "api"], { encoding: "utf8" });
  expect(logs).toContain("shop API listening on 3000 (3 products)");
  const cart = await createCart();
  expect(cart.status).toBe(201);
  const added = await addItem(cart.body.id, { sku: "MUG-1", qty: 1 });
  expect(added.status).toBe(201);
  expect(added.body.subtotal).toBe(1200);
});
