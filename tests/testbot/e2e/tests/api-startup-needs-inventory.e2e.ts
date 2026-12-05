// The API loads the product list from the inventory service when it starts, and does not serve without it.
// Runs the api image the stack's docker compose build makes (project skyramp-shop), so it needs docker and that stack.
import { spawnSync } from "node:child_process";
import { test, expect } from "@playwright/test";

const API = process.env.SKYRAMP_TEST_SERVICE_URL_API || "http://localhost:3000";
const PROJECT = process.env.COMPOSE_PROJECT_NAME || "skyramp-shop";
const API_IMAGE = `${PROJECT}-api`;

function runApiImage(args: string[]) {
    const r = spawnSync("docker", ["run", "--rm", ...args, API_IMAGE], { encoding: "utf8", timeout: 25000 });
    return { exit: r.status, signal: r.signal, stdout: r.stdout || "", stderr: r.stderr || "" };
}

test.describe("API start-up loads the product list from inventory", () => {
    test.setTimeout(60000);

    test("the API exits without listening when nothing answers at the inventory address", async () => {
        const r = runApiImage(["-e", "INVENTORY_URL=http://127.0.0.1:9", "-e", "PORT=3999"]);
        expect(r.signal, "the API must exit by itself, not be stopped by the timeout").toBeNull();
        expect(r.exit).toBe(1);
        expect(r.stderr).toContain("cannot load products from the inventory service");
        expect(r.stderr).toContain("start inventory before the API");
        expect(r.stdout).not.toContain("listening");
    });

    test("the API exits without listening when the inventory address has no product list", async () => {
        // The running API answers 404 at /products, as an inventory without the product list would.
        const r = runApiImage(["--network", `${PROJECT}_default`, "-e", "INVENTORY_URL=http://api:3000", "-e", "PORT=3999"]);
        expect(r.signal, "the API must exit by itself, not be stopped by the timeout").toBeNull();
        expect(r.exit).toBe(1);
        expect(r.stderr).toContain("inventory answered 404");
        expect(r.stderr).toContain("start inventory before the API");
        expect(r.stdout).not.toContain("listening");
    });

    test("started after inventory, the API container runs and serves carts", async ({ request }) => {
        const state = spawnSync("docker", ["inspect", "-f", "{{.State.Status}}", `${PROJECT}-api-1`], { encoding: "utf8" });
        expect(state.stdout.trim()).toBe("running");

        const health = await request.get(`${API}/health`);
        expect(health.status()).toBe(200);
        expect(await health.json()).toEqual({ status: "ok" });

        const cart = await request.post(`${API}/api/carts`, { data: {} });
        expect(cart.status()).toBe(201);
        const { id } = await cart.json();
        const item = await request.post(`${API}/api/carts/${id}/items`, { data: { sku: "MUG-1", qty: 1 } });
        expect(item.status()).toBe(201);
        expect((await item.json()).subtotal).toBe(1200);
    });
});
