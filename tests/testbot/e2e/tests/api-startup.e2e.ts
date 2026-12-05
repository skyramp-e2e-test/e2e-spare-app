// Start-up of the shop API: it loads the product list from the inventory service and does not start without it.
// Runs the API image docker compose builds (SHOP_API_IMAGE, default skyramp-shop-api) on the host network.
import { test, expect } from "@playwright/test";
import { spawn } from "child_process";
import http from "http";
import net from "net";

const IMAGE = process.env.SHOP_API_IMAGE || "skyramp-shop-api";

const freePort = (): Promise<number> =>
  new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once("error", reject);
    s.listen(0, "127.0.0.1", () => {
      const port = (s.address() as net.AddressInfo).port;
      s.close(() => resolve(port));
    });
  });

/** Runs the API container with the given env and resolves with its exit code and output once it exits. */
const runApi = (env: Record<string, string>): Promise<{ code: number | null; output: string }> =>
  new Promise((resolve, reject) => {
    const args = ["run", "--rm", "--network", "host"];
    for (const [k, v] of Object.entries(env)) args.push("-e", `${k}=${v}`);
    const child = spawn("docker", [...args, IMAGE]);
    let output = "";
    child.stdout.on("data", (d) => (output += d));
    child.stderr.on("data", (d) => (output += d));
    child.on("error", reject);
    child.on("close", (code) => resolve({ code, output }));
  });

const answers = async (port: number): Promise<boolean> => {
  try {
    await fetch(`http://127.0.0.1:${port}/health`, { signal: AbortSignal.timeout(2000) });
    return true;
  } catch {
    return false;
  }
};

test("the API exits when the inventory service cannot be reached", async () => {
  test.setTimeout(60000);
  const [apiPort, closedPort] = [await freePort(), await freePort()];
  const { code, output } = await runApi({ PORT: String(apiPort), INVENTORY_URL: `http://127.0.0.1:${closedPort}` });
  expect(code).toBe(1);
  expect(output).toContain("cannot load products from the inventory service");
  expect(output).toContain("start inventory before the API");
  expect(await answers(apiPort)).toBe(false);
});

test("the API exits when the inventory service answers GET /products with an error", async () => {
  test.setTimeout(60000);
  const stub = http.createServer((_req, res) => {
    res.writeHead(500, { "content-type": "application/json" });
    res.end(`{"error":"boom"}`);
  });
  await new Promise<void>((resolve) => stub.listen(0, "127.0.0.1", resolve));
  try {
    const stubPort = (stub.address() as net.AddressInfo).port;
    const apiPort = await freePort();
    const { code, output } = await runApi({ PORT: String(apiPort), INVENTORY_URL: `http://127.0.0.1:${stubPort}` });
    expect(code).toBe(1);
    expect(output).toContain("inventory answered 500");
    expect(output).toContain("start inventory before the API");
    expect(await answers(apiPort)).toBe(false);
  } finally {
    await new Promise((resolve) => stub.close(resolve));
  }
});
