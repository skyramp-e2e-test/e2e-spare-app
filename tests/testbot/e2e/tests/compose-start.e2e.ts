// The documented start (docker compose up, all services at once) brings the API up with inventory, every time.
// Stops and restarts the whole compose project: run this file on its own, never beside other tests of the app.
import { test, expect } from "@playwright/test";
import { execFile } from "node:child_process";
import path from "node:path";

const REPO = path.resolve(__dirname, "../../../..");
const PROJECT = process.env.COMPOSE_PROJECT_NAME || "skyramp-shop";
const API = "http://localhost:3000";

function compose(...args: string[]): Promise<string> {
    return new Promise((resolve, reject) =>
        execFile("docker", ["compose", "-p", PROJECT, "-f", path.join(REPO, "docker-compose.yml"), ...args],
            { cwd: REPO, timeout: 120_000 },
            (error, stdout, stderr) => (error ? reject(new Error(`${error.message}\n${stderr}`)) : resolve(`${stdout}`))),
    );
}

async function apiHealthy(): Promise<boolean> {
    try {
        return (await fetch(`${API}/health`, { signal: AbortSignal.timeout(2000) })).status === 200;
    } catch {
        return false;
    }
}

test("docker compose up starts the API with inventory, three times in a row", async () => {
    test.setTimeout(240_000);
    try {
        for (let round = 1; round <= 3; round++) {
            await compose("down", "-t", "5");
            await compose("up", "-d");
            await expect.poll(apiHealthy, { timeout: 20_000, message: `round ${round}: GET /health` }).toBe(true);
            const running = (await compose("ps", "--status", "running", "--services")).split(/\s+/);
            expect(running, `round ${round}: running services`).toContain("api");
            const cart = await (await fetch(`${API}/api/carts`, { method: "POST" })).json();
            const r = await fetch(`${API}/api/carts/${cart.id}/items`, {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ sku: "MUG-1", qty: 1 }),
            });
            expect(r.status, `round ${round}`).toBe(201);
            expect((await r.json()).subtotal, `round ${round}`).toBe(1200);
        }
    } finally {
        // Leave the app running, inventory first, as the run found it.
        await compose("up", "-d", "inventory");
        await expect.poll(async () => {
            try {
                return (await fetch("http://localhost:4000/health")).status;
            } catch {
                return 0;
            }
        }, { timeout: 60_000 }).toBe(200);
        await compose("up", "-d", "api");
    }
});
