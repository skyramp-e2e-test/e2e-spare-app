// API start-up: it loads the product list from the inventory service and refuses to serve without it.
// Starts extra API containers from the compose image (<COMPOSE_PROJECT_NAME>-api) on the host network.
import { test, expect } from "@playwright/test";
import { execFile } from "node:child_process";
import http from "node:http";
import type { AddressInfo } from "node:net";

const API = process.env.SKYRAMP_TEST_SERVICE_URL_API || "http://localhost:3000";
const PROJECT = process.env.COMPOSE_PROJECT_NAME || "skyramp-shop";
const IMAGE = `${PROJECT}-api`;

type Run = { code: number | null; output: string };

// Runs the API image with the given inventory address and port; resolves when the container exits or after 20 s.
function runApi(inventoryUrl: string, port: number): Promise<Run> {
    const name = `shop-api-startup-test-${port}`;
    return new Promise((resolve) => {
        execFile(
            "docker",
            ["run", "--rm", "--name", name, "--network", "host", "-e", `INVENTORY_URL=${inventoryUrl}`, "-e", `PORT=${port}`, IMAGE],
            { timeout: 20_000 },
            (error, stdout, stderr) => {
                const code = error ? (typeof (error as any).code === "number" ? (error as any).code : null) : 0;
                resolve({ code, output: `${stdout}${stderr}` });
            },
        );
    });
}

function killApi(port: number): Promise<void> {
    return new Promise((resolve) => execFile("docker", ["rm", "-f", `shop-api-startup-test-${port}`], () => resolve()));
}

async function answers(port: number): Promise<boolean> {
    try {
        await fetch(`http://127.0.0.1:${port}/health`, { signal: AbortSignal.timeout(2000) });
        return true;
    } catch {
        return false;
    }
}

// A stand-in inventory that answers GET /products with the given status and body.
async function standIn(status: number, body: string): Promise<http.Server> {
    const server = http.createServer((req, res) => {
        res.writeHead(status, { "content-type": status === 200 && body === "not json" ? "text/plain" : "application/json" });
        res.end(body);
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    return server;
}

test.describe("API start-up needs the inventory product list", () => {
    test.describe.configure({ timeout: 40_000 });

    test("the API exits with an error naming inventory when inventory is not reachable", async () => {
        const port = 3101;
        try {
            const run = await runApi("http://127.0.0.1:1", port);
            expect(run.code).toBe(1);
            expect(run.output).toContain("cannot load products from the inventory service");
            expect(run.output).toContain("start inventory before the API");
            expect(await answers(port)).toBe(false);
        } finally {
            await killApi(port);
        }
    });

    for (const [title, status, body, port, mention] of [
        ["answers GET /products with 500", 500, '{"error":"boom"}', 3102, "500"],
        ["answers GET /products with 404", 404, '{"error":"not found"}', 3103, "404"],
        ["answers GET /products with a body that is not JSON", 200, "not json", 3104, ""],
    ] as const) {
        test(`the API does not start when inventory ${title}`, async () => {
            const server = await standIn(status, body);
            try {
                const { port: standInPort } = server.address() as AddressInfo;
                const run = await runApi(`http://127.0.0.1:${standInPort}`, port);
                expect(run.code).toBe(1);
                expect(run.output).toContain("cannot load products from the inventory service");
                if (mention) expect(run.output).toContain(mention);
                expect(await answers(port)).toBe(false);
            } finally {
                server.close();
                await killApi(port);
            }
        });
    }

    test("with inventory up first, the API serves carts priced from inventory", async () => {
        const health = await fetch(`${API}/health`);
        expect(health.status).toBe(200);
        const cart = await (await fetch(`${API}/api/carts`, { method: "POST" })).json();
        const r = await fetch(`${API}/api/carts/${cart.id}/items`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ sku: "MUG-1", qty: 1 }),
        });
        expect(r.status).toBe(201);
        expect((await r.json()).subtotal).toBe(1200);
    });
});
