// Shop API start-up: it loads the product list from inventory before it serves, and the README's
// `docker compose up --build` brings it up serving carts. Needs Docker; builds the images from this checkout.
import { test, expect } from "@playwright/test";
import { execFileSync, spawn } from "child_process";
import fs from "fs";
import http from "http";
import net from "net";
import os from "os";
import path from "path";

const REPO = path.resolve(__dirname, "../../../..");
const API_IMAGE = "shop-api-startup-check";
const COMPOSE_PROJECT = "shop-compose-check";
const COMPOSE_API_PORT = 13000;
const COMPOSE_INVENTORY_PORT = 14000;

test.describe.configure({ mode: "serial" });

function freePort(): Promise<number> {
    return new Promise((resolve, reject) => {
        const srv = net.createServer();
        srv.listen(0, "127.0.0.1", () => {
            const { port } = srv.address() as net.AddressInfo;
            srv.close(() => resolve(port));
        });
        srv.on("error", reject);
    });
}

/** Starts the API image on the host network; resolves with its exit code and output once it exits, or null after 15 s. */
function runApi(inventoryUrl: string, port: number): Promise<{ code: number | null; output: string }> {
    const name = `${API_IMAGE}-${port}`;
    return new Promise((resolve) => {
        const child = spawn("docker", ["run", "--rm", "--name", name, "--network", "host", "-e", `INVENTORY_URL=${inventoryUrl}`, "-e", `PORT=${port}`, API_IMAGE]);
        let output = "";
        child.stdout.on("data", (d) => (output += d));
        child.stderr.on("data", (d) => (output += d));
        const timer = setTimeout(() => {
            spawn("docker", ["rm", "-f", name]);
            resolve({ code: null, output });
        }, 15000);
        child.on("exit", (code) => {
            clearTimeout(timer);
            resolve({ code, output });
        });
    });
}

async function answers(port: number): Promise<boolean> {
    try {
        await fetch(`http://127.0.0.1:${port}/api/carts`, { method: "POST" });
        return true;
    } catch {
        return false;
    }
}

test.beforeAll(() => {
    test.setTimeout(300000);
    execFileSync("docker", ["build", "-q", "-t", API_IMAGE, REPO], { stdio: "pipe" });
});

test("API exits when inventory is unreachable at start", async () => {
    test.setTimeout(60000);
    const port = await freePort();
    const { code, output } = await runApi("http://127.0.0.1:1", port);
    expect(code, output).not.toBeNull();
    expect(code).not.toBe(0);
    expect(output).toContain("cannot load products from the inventory service");
    expect(await answers(port)).toBe(false);
});

test("API exits when inventory answers GET /products with 500", async () => {
    test.setTimeout(60000);
    const stub = http.createServer((_req, res) => {
        res.writeHead(500, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: "boom" }));
    });
    await new Promise<void>((resolve) => stub.listen(0, "127.0.0.1", resolve));
    const stubPort = (stub.address() as net.AddressInfo).port;
    try {
        const port = await freePort();
        const { code, output } = await runApi(`http://127.0.0.1:${stubPort}`, port);
        expect(code, output).toBe(1);
        expect(output).toContain("cannot load products from the inventory service (inventory answered 500)");
        expect(await answers(port)).toBe(false);
    } finally {
        stub.close();
    }
});

test("docker compose up --build brings the API up serving carts", async () => {
    test.setTimeout(300000);
    // Same compose file as the README, on other host ports so it can run beside an already running shop.
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "shop-compose-"));
    const override = path.join(dir, "ports.yml");
    fs.writeFileSync(
        override,
        `services:\n  inventory:\n    ports: !override\n      - "${COMPOSE_INVENTORY_PORT}:4000"\n  api:\n    ports: !override\n      - "${COMPOSE_API_PORT}:3000"\n`,
    );
    const compose = (...args: string[]) =>
        execFileSync("docker", ["compose", "-p", COMPOSE_PROJECT, "-f", path.join(REPO, "docker-compose.yml"), "-f", override, ...args], {
            cwd: REPO,
            stdio: "pipe",
        }).toString();
    try {
        compose("up", "-d", "--build");
        const base = `http://127.0.0.1:${COMPOSE_API_PORT}`;
        await expect
            .poll(async () => (await fetch(`${base}/health`).then((r) => r.status).catch(() => 0)), { timeout: 60000 })
            .toBe(200);
        const state = compose("ps", "--all", "--format", "{{.Service}} {{.State}}");
        expect(state).toContain("api running");

        const cart = await (await fetch(`${base}/api/carts`, { method: "POST" })).json();
        const add = await fetch(`${base}/api/carts/${cart.id}/items`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ sku: "MUG-1", qty: 1 }),
        });
        expect(add.status).toBe(201);
        expect((await add.json()).subtotal).toBe(1200);
    } finally {
        compose("down", "--remove-orphans");
        fs.rmSync(dir, { recursive: true, force: true });
    }
});
