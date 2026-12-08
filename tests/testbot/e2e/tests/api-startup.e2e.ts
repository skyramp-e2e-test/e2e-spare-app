// The API loads its product list from the inventory service when it starts: when it cannot, it must exit
// instead of serving. Each test starts the built API image (docker compose service "api") with --network host,
// pointed at an inventory address that is down or answers an error, and checks it exits 1 and never listens.
import { test } from "@playwright/test";
import assert from "assert";
import { execFile } from "child_process";
import http from "http";
import net from "net";

const API_IMAGE = process.env.SHOP_API_IMAGE || "skyramp-shop-api";

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const { port } = srv.address() as net.AddressInfo;
      srv.close(() => resolve(port));
    });
  });
}

/** Runs the API image to its end (30 s at most): its exit code and its output. */
function startApi(inventoryUrl: string, port: number): Promise<{ code: number | null; output: string }> {
  const name = `shop-api-startup-${process.pid}-${port}`;
  return new Promise((resolve) => {
    execFile(
      "docker",
      ["run", "--rm", "--name", name, "--network", "host", "-e", `INVENTORY_URL=${inventoryUrl}`, "-e", `PORT=${port}`, API_IMAGE],
      { timeout: 30000 },
      (error, stdout, stderr) => {
        const code = error ? (typeof error.code === "number" ? error.code : null) : 0;
        if (code === null) execFile("docker", ["rm", "-f", name], () => undefined);
        resolve({ code, output: `${stdout}${stderr}` });
      },
    );
  });
}

function listening(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.connect(port, "127.0.0.1");
    socket.once("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.once("error", () => resolve(false));
  });
}

/** An inventory stand-in that answers every request with the given status. */
async function stubInventory(status: number): Promise<{ url: string; close: () => Promise<void> }> {
  const server = http.createServer((_req, res) => {
    res.statusCode = status;
    res.setHeader("content-type", "application/json");
    res.end("{}");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const { port } = server.address() as net.AddressInfo;
  return { url: `http://127.0.0.1:${port}`, close: () => new Promise((resolve) => server.close(() => resolve())) };
}

test.describe("API start-up without the inventory product list", () => {
  test.setTimeout(60000);

  test("exits 1 naming the inventory service when nothing answers at its address", async () => {
    const port = await freePort();
    const { code, output } = await startApi("http://127.0.0.1:1", port);
    assert.strictEqual(code, 1, `exit code; output: ${output}`);
    assert.match(output, /cannot load products from the inventory service/);
    assert.strictEqual(await listening(port), false, "nothing listens on the API port");
  });

  test("exits 1 naming the inventory service when its host does not resolve", async () => {
    const port = await freePort();
    const { code, output } = await startApi("http://no-such-host.invalid:4000", port);
    assert.strictEqual(code, 1, `exit code; output: ${output}`);
    assert.match(output, /cannot load products from the inventory service/);
    assert.strictEqual(await listening(port), false, "nothing listens on the API port");
  });

  async function exitsOnStatus(status: number) {
    const stub = await stubInventory(status);
    try {
      const port = await freePort();
      const { code, output } = await startApi(stub.url, port);
      assert.strictEqual(code, 1, `exit code; output: ${output}`);
      assert.match(output, /cannot load products from the inventory service/);
      assert.match(output, new RegExp(`\\b${status}\\b`));
      assert.strictEqual(await listening(port), false, "nothing listens on the API port");
    } finally {
      await stub.close();
    }
  }

  test("exits 1 naming status 500 when inventory answers GET /products with 500", async () => {
    await exitsOnStatus(500);
  });

  test("exits 1 naming status 404 when inventory answers GET /products with 404", async () => {
    await exitsOnStatus(404);
  });
});
