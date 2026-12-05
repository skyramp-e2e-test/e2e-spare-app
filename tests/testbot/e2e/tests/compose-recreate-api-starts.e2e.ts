// The README starts the shop with `docker compose up`: the API must come up after inventory each time the stack
// is (re)created. Recreates both containers of the running stack (project skyramp-shop), which clears their
// in-memory data: run this file on its own.
import { spawnSync } from "node:child_process";
import path from "node:path";
import { test, expect } from "@playwright/test";

const API = process.env.SKYRAMP_TEST_SERVICE_URL_API || "http://localhost:3000";
const PROJECT = process.env.COMPOSE_PROJECT_NAME || "skyramp-shop";
const COMPOSE_FILE = path.resolve(__dirname, "../../../../docker-compose.yml");

const compose = (...args: string[]) =>
    spawnSync("docker", ["compose", "-p", PROJECT, "-f", COMPOSE_FILE, ...args], { encoding: "utf8", timeout: 120000 });
const apiState = () =>
    spawnSync("docker", ["inspect", "-f", "{{.State.Status}}", `${PROJECT}-api-1`], { encoding: "utf8" }).stdout.trim();

async function healthy(request: import("@playwright/test").APIRequestContext) {
    try {
        return (await request.get(`${API}/health`, { timeout: 2000 })).status();
    } catch {
        return 0;
    }
}

test("a fresh docker compose up of both services leaves the API running and serving", async ({ request }) => {
    test.setTimeout(240000);
    try {
        for (let round = 1; round <= 3; round++) {
            const up = compose("up", "-d", "--force-recreate", "inventory", "api");
            expect(up.status, up.stderr).toBe(0);
            await expect.poll(() => healthy(request), { timeout: 30000, message: `round ${round}: GET /health` }).toBe(200);
            expect(apiState(), `round ${round}: api container state`).toBe("running");
            const cart = await request.post(`${API}/api/carts`, { data: {} });
            expect(cart.status()).toBe(201);
            const item = await request.post(`${API}/api/carts/${(await cart.json()).id}/items`, { data: { sku: "MUG-1", qty: 1 } });
            expect(item.status()).toBe(201);
        }
    } finally {
        // Leave the stack serving for whatever runs next: inventory first, then the API.
        if ((await healthy(request)) !== 200) compose("up", "-d", "--no-deps", "api");
    }
});
