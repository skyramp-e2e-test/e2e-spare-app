// The API refuses to start without the inventory's price list. Runs the API image that docker compose builds
// (skyramp-shop-api, override with SHOP_API_IMAGE) against an unreachable or failing inventory.
import { test, expect } from "@playwright/test";
import { spawnSync } from "child_process";

const API_IMAGE = process.env.SHOP_API_IMAGE || "skyramp-shop-api";
const STAND_IN_IMAGE = "node:20-alpine";

const docker = (args: string[], timeoutMs = 30000) => spawnSync("docker", args, { encoding: "utf8", timeout: timeoutMs });

/** Runs the API container in the foreground until it exits (or 20s pass) and returns its exit status and output. */
function runApi(inventoryUrl: string, port: number) {
  const name = `shop-api-startup-${process.pid}-${port}`;
  const r = docker(
    ["run", "--rm", "--name", name, "--network", "host", "-e", `INVENTORY_URL=${inventoryUrl}`, "-e", `PORT=${port}`, API_IMAGE],
    20000,
  );
  if (r.status === null) docker(["rm", "-f", name]);
  return r;
}

/** Starts a stand-in inventory on the host network that answers GET /products with the given status and body. */
function startStandIn(port: number, status: number, body: string) {
  const name = `shop-inventory-stand-in-${process.pid}-${port}`;
  const script =
    `require('http').createServer((q,s)=>{s.writeHead(${status},{'content-type':'application/json'});s.end(${JSON.stringify(body)})})` +
    `.listen(${port},()=>console.log('ready'))`;
  const r = docker(["run", "-d", "--rm", "--name", name, "--network", "host", STAND_IN_IMAGE, "node", "-e", script]);
  expect(r.status, r.stderr).toBe(0);
  return name;
}

async function waitForStandIn(port: number) {
  await expect
    .poll(async () => {
      try {
        return (await fetch(`http://127.0.0.1:${port}/products`)).status;
      } catch {
        return 0;
      }
    }, { timeout: 15000 })
    .not.toBe(0);
}

async function nothingListensOn(port: number) {
  let reached = true;
  try {
    await fetch(`http://127.0.0.1:${port}/health`, { signal: AbortSignal.timeout(2000) });
  } catch {
    reached = false;
  }
  expect(reached, `something answers on port ${port}`).toBe(false);
}

test.describe("API start-up needs the inventory price list", () => {
  test.setTimeout(60000);

  test("the API exits with status 1 when the inventory service cannot be reached", async () => {
    const r = runApi("http://127.0.0.1:9", 3051);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("cannot load products from the inventory service");
    expect(r.stdout).not.toContain("shop API listening");
    await nothingListensOn(3051);
  });

  test("the API exits with status 1 when the inventory answers GET /products with 500", async () => {
    const standIn = startStandIn(4555, 500, '{"error":"boom"}');
    try {
      await waitForStandIn(4555);
      const r = runApi("http://127.0.0.1:4555", 3055);
      expect(r.status).toBe(1);
      expect(r.stderr).toContain("cannot load products from the inventory service");
      expect(r.stderr).toContain("inventory answered 500");
      expect(r.stdout).not.toContain("shop API listening");
      await nothingListensOn(3055);
    } finally {
      docker(["rm", "-f", standIn]);
    }
  });

  test("the API exits with status 1 when the inventory answers GET /products with a body that is not JSON", async () => {
    const standIn = startStandIn(4556, 200, "not json");
    try {
      await waitForStandIn(4556);
      const r = runApi("http://127.0.0.1:4556", 3056);
      expect(r.status).toBe(1);
      expect(r.stderr).toContain("cannot load products from the inventory service");
      expect(r.stdout).not.toContain("shop API listening");
      await nothingListensOn(3056);
    } finally {
      docker(["rm", "-f", standIn]);
    }
  });
});
