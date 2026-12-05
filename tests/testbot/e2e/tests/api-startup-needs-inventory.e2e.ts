// The shop API loads its product list from the inventory service at start-up and does not serve without it.
// Runs the API image (built by the repo's docker-compose.yml) under docker.
import { test, expect } from "@playwright/test";
import { execFileSync, spawnSync } from "child_process";
import http from "http";
import net from "net";
import fs from "fs";
import os from "os";
import path from "path";

const REPO = path.resolve(__dirname, "../../../..");
const API_IMAGE = process.env.SHOP_API_IMAGE || "shop-sut-api";

const docker = (...args: string[]) => spawnSync("docker", args, { encoding: "utf8" });

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.listen(0, "127.0.0.1", () => {
      const port = (s.address() as net.AddressInfo).port;
      s.close(() => resolve(port));
    });
    s.on("error", reject);
  });
}

/** Starts the API image detached with the given inventory URL, waits for it to exit, and returns its exit code and output. */
async function runApi(inventoryUrl: string): Promise<{ exit: number | null; stdout: string; stderr: string }> {
  const port = await freePort();
  const name = `shop-api-startup-e2e-${process.pid}-${Date.now()}`;
  const run = docker("run", "-d", "--name", name, "--network", "host", "-e", `INVENTORY_URL=${inventoryUrl}`, "-e", `PORT=${port}`, API_IMAGE);
  if (run.status !== 0) throw new Error(`docker run failed: ${run.stderr}`);
  try {
    let exit: number | null = null;
    await expect
      .poll(() => {
        const s = docker("inspect", "-f", "{{.State.Status}} {{.State.ExitCode}}", name).stdout.trim().split(" ");
        if (s[0] === "exited") exit = Number(s[1]);
        return s[0];
      }, { timeout: 15_000 })
      .toBe("exited");
    const logs = docker("logs", name);
    return { exit, stdout: logs.stdout, stderr: logs.stderr };
  } finally {
    docker("rm", "-f", name);
  }
}

/** A stand-in for the inventory service that answers every request with the given status and body. */
async function standIn(status: number, body: string): Promise<{ url: string; close: () => Promise<void> }> {
  const server = http.createServer((_req, res) => {
    res.writeHead(status, { "content-type": "application/json" });
    res.end(body);
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  const port = (server.address() as net.AddressInfo).port;
  return { url: `http://127.0.0.1:${port}`, close: () => new Promise((r) => server.close(() => r())) };
}

test.describe("API start-up without the inventory product list", () => {
  test("the API exits with a reason when the inventory service cannot be reached", async () => {
    const r = await runApi("http://127.0.0.1:9");
    expect(r.exit).toBe(1);
    expect(r.stderr).toContain("cannot load products from the inventory service");
    expect(r.stderr).toContain("start inventory before the API");
    expect(r.stdout + r.stderr).not.toContain("listening");
  });

  for (const status of [500, 404]) {
    test(`the API exits when inventory answers GET /products with ${status}`, async () => {
      const inv = await standIn(status, JSON.stringify({ error: "stand-in" }));
      try {
        const r = await runApi(inv.url);
        expect(r.exit).toBe(1);
        expect(r.stderr).toContain("cannot load products from the inventory service");
        expect(r.stderr).toContain(`inventory answered ${status}`);
        expect(r.stdout + r.stderr).not.toContain("listening");
      } finally {
        await inv.close();
      }
    });
  }

  test("the API exits when inventory answers GET /products with a body that is not JSON", async () => {
    const inv = await standIn(200, "<html>");
    try {
      const r = await runApi(inv.url);
      expect(r.exit).toBe(1);
      expect(r.stderr).toContain("cannot load products from the inventory service");
      expect(r.stdout + r.stderr).not.toContain("listening");
    } finally {
      await inv.close();
    }
  });
});

test.describe("docker compose up", () => {
  test("a cold start of both services brings the API up with all products, every time", async () => {
    test.setTimeout(600_000);
    const project = "shop-startup-e2e";
    const apiPort = await freePort();
    const invPort = await freePort();
    // The repo's docker-compose.yml with its host ports moved, so it does not clash with a shop already running.
    const override = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "shop-compose-")), "ports.yml");
    fs.writeFileSync(
      override,
      `services:\n  inventory:\n    ports: !override\n      - "${invPort}:4000"\n  api:\n    ports: !override\n      - "${apiPort}:3000"\n`,
    );
    const compose = (...args: string[]) =>
      spawnSync("docker", ["compose", "-p", project, "-f", path.join(REPO, "docker-compose.yml"), "-f", override, ...args], {
        encoding: "utf8",
        cwd: REPO,
      });
    try {
      const build = compose("build");
      expect(build.status, build.stderr).toBe(0);
      for (let round = 1; round <= 5; round++) {
        compose("down", "--remove-orphans");
        const up = compose("up", "-d");
        expect(up.status, `round ${round}: ${up.stderr}`).toBe(0);
        await expect
          .poll(() => compose("logs", "api").stdout, { timeout: 30_000, message: `round ${round}: api log` })
          .toMatch(/shop API listening on 3000 \(3 products\)|cannot load products/);
        const logs = compose("logs", "api").stdout + compose("logs", "api").stderr;
        expect(logs, `round ${round}: api log`).toContain("shop API listening on 3000 (3 products)");
        const state = compose("ps", "-a", "--format", "{{.State}}", "api").stdout.trim();
        expect(state, `round ${round}: api state`).toBe("running");
        const res = await fetch(`http://127.0.0.1:${apiPort}/api/carts`, { method: "POST" });
        expect(res.status, `round ${round}: POST /api/carts`).toBe(201);
      }
    } finally {
      compose("down", "--remove-orphans");
      execFileSync("rm", ["-rf", path.dirname(override)]);
    }
  });
});
