// Carts, promo codes and checkout priced from the product list the inventory service serves (GET /products).
// Started from a Skyramp integration draft; requests go through the Skyramp client.
import { test, expect } from "@playwright/test";
import { SkyrampClient, getBaseUrl } from "@skyramp/skyramp";

const API = getBaseUrl("SKYRAMP_TEST_SERVICE_URL_API", "http://localhost:3000");
const INVENTORY = getBaseUrl("SKYRAMP_TEST_SERVICE_URL_INVENTORY", "http://localhost:4000");

const client = new SkyrampClient();

type Answer = { status: number; body: any };

async function send(url: string, method: string, path: string, body?: unknown): Promise<Answer> {
    const response = await client.sendRequest({
        url,
        path,
        method,
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    let parsed: any = null;
    try {
        parsed = JSON.parse(response.responseBody);
    } catch {
        parsed = response.responseBody;
    }
    return { status: response.statusCode, body: parsed };
}

const api = (method: string, path: string, body?: unknown) => send(API, method, path, body);

async function newCart(): Promise<string> {
    const r = await api("POST", "/api/carts", {});
    expect(r.status).toBe(201);
    return r.body.id;
}

async function addItem(cartId: string, sku: unknown, qty: unknown): Promise<Answer> {
    return api("POST", `/api/carts/${cartId}/items`, { sku, qty });
}

async function products(): Promise<Record<string, { name: string; price: number }>> {
    const r = await send(INVENTORY, "GET", "/products");
    expect(r.status).toBe(200);
    return r.body.products;
}

async function available(sku: string): Promise<number> {
    const r = await send(INVENTORY, "GET", `/stock/${sku}`);
    expect(r.status).toBe(200);
    return r.body.available;
}

// The id the next order will get: the first id GET /api/orders/:id does not know.
async function nextOrderId(): Promise<number> {
    let id = 1;
    while ((await api("GET", `/api/orders/${id}`)).status === 200) id++;
    return id;
}

test.describe("price list from the inventory service", () => {
    test("inventory serves the product list with names and prices in cents", async () => {
        const r = await send(INVENTORY, "GET", "/products");
        expect(r.status).toBe(200);
        expect(r.body).toEqual({
            products: {
                "MUG-1": { name: "Mug", price: 1200 },
                "TEE-1": { name: "T-shirt", price: 2500 },
                "CAP-1": { name: "Cap", price: 1800 },
            },
        });
        for (const p of Object.values(r.body.products) as { price: number }[]) {
            expect(Number.isInteger(p.price)).toBe(true);
        }
    });

    test("cart totals use the prices inventory serves", async () => {
        const list = await products();
        const id = await newCart();
        const first = await addItem(id, "MUG-1", 2);
        expect(first.status).toBe(201);
        expect(first.body.subtotal).toBe(2 * list["MUG-1"].price);
        expect(first.body.subtotal).toBe(2400);
        const second = await addItem(id, "TEE-1", 1);
        expect(second.status).toBe(201);
        expect(second.body.subtotal).toBe(2 * list["MUG-1"].price + list["TEE-1"].price);
        expect(second.body).toMatchObject({ subtotal: 4900, discount: 0, total: 4900 });
        const read = await api("GET", `/api/carts/${id}`);
        expect(read.status).toBe(200);
        expect(read.body).toMatchObject({ subtotal: 4900, discount: 0, total: 4900 });
    });

    test("every product is added with its inventory name and priced at its inventory price", async () => {
        const list = await products();
        expect(Object.keys(list).sort()).toEqual(["CAP-1", "MUG-1", "TEE-1"]);
        const expected: Record<string, number> = { "MUG-1": 2400, "TEE-1": 5000, "CAP-1": 3600 };
        for (const sku of Object.keys(list)) {
            const id = await newCart();
            const r = await addItem(id, sku, 2);
            expect(r.status, sku).toBe(201);
            expect(r.body.items, sku).toEqual([{ sku, name: list[sku].name, qty: 2 }]);
            expect(r.body.subtotal, sku).toBe(2 * list[sku].price);
            expect(r.body.subtotal, sku).toBe(expected[sku]);
            expect(r.body.discount, sku).toBe(0);
            expect(r.body.total, sku).toBe(r.body.subtotal);
        }
    });

    test("each cart line carries the product name from inventory", async () => {
        const list = await products();
        const id = await newCart();
        const first = await addItem(id, "MUG-1", 2);
        expect(first.status).toBe(201);
        expect(first.body.items).toEqual([{ sku: "MUG-1", name: "Mug", qty: 2 }]);
        expect((await addItem(id, "MUG-1", 3)).status).toBe(201);
        const last = await addItem(id, "TEE-1", 1);
        expect(last.status).toBe(201);
        const lines = [
            { sku: "MUG-1", name: "Mug", qty: 5 },
            { sku: "TEE-1", name: "T-shirt", qty: 1 },
        ];
        expect(last.body.items).toEqual(lines);
        expect(last.body.items.map((l: { name: string }) => l.name)).toEqual([list["MUG-1"].name, list["TEE-1"].name]);
        const read = await api("GET", `/api/carts/${id}`);
        expect(read.body.items).toEqual(lines);
    });

    test("a SKU not in the inventory product list is refused and the cart is unchanged", async () => {
        const id = await newCart();
        expect((await addItem(id, "MUG-1", 1)).status).toBe(201);
        for (const sku of ["NOPE-1", "mug-1", "MUG-1 ", ""]) {
            const r = await addItem(id, sku, 1);
            expect(r.status, JSON.stringify(sku)).toBe(404);
            expect(r.body, JSON.stringify(sku)).toEqual({ error: "unknown sku" });
        }
        const noSku = await api("POST", `/api/carts/${id}/items`, { qty: 1 });
        expect(noSku.status).toBe(404);
        expect(noSku.body).toEqual({ error: "unknown sku" });
        const read = await api("GET", `/api/carts/${id}`);
        expect(read.body.items).toEqual([{ sku: "MUG-1", name: "Mug", qty: 1 }]);
        expect(read.body.subtotal).toBe(1200);
    });

    test("a quantity sent as a numeric string is added and priced", async () => {
        const id = await newCart();
        expect((await addItem(id, "MUG-1", 1)).status).toBe(201);
        const r = await addItem(id, "MUG-1", "2");
        expect(r.status).toBe(201);
        expect(r.body.items).toEqual([{ sku: "MUG-1", name: "Mug", qty: 3 }]);
        expect(r.body.subtotal).toBe(3600);
    });

    test("a quantity that is not a positive integer is refused and the cart is unchanged", async () => {
        const id = await newCart();
        expect((await addItem(id, "MUG-1", 1)).status).toBe(201);
        for (const qty of [0, -1, 1.5, "x", null]) {
            const r = await addItem(id, "MUG-1", qty);
            expect(r.status, JSON.stringify(qty)).toBe(400);
            expect(r.body, JSON.stringify(qty)).toEqual({ error: "qty must be a positive integer" });
        }
        const read = await api("GET", `/api/carts/${id}`);
        expect(read.body.items).toEqual([{ sku: "MUG-1", name: "Mug", qty: 1 }]);
        expect(read.body.subtotal).toBe(1200);
    });

    test("an order is priced from inventory prices and its lines carry the product names", async () => {
        const id = await newCart();
        expect((await addItem(id, "MUG-1", 2)).status).toBe(201);
        expect((await addItem(id, "TEE-1", 1)).status).toBe(201);
        const r = await api("POST", "/api/checkout", { cartId: id });
        expect(r.status).toBe(201);
        expect(r.body).toMatchObject({
            cartId: id,
            items: [
                { sku: "MUG-1", name: "Mug", qty: 2 },
                { sku: "TEE-1", name: "T-shirt", qty: 1 },
            ],
            subtotal: 4900,
            discount: 0,
            total: 4900,
        });
        const read = await api("GET", `/api/orders/${r.body.id}`);
        expect(read.status).toBe(200);
        expect(read.body).toEqual(r.body);
    });
});

test.describe("promo codes on inventory prices", () => {
    test("SAVE10 and FIVEOFF discount a cart priced from inventory", async () => {
        const a = await newCart();
        expect((await addItem(a, "MUG-1", 2)).status).toBe(201);
        const save = await api("POST", `/api/carts/${a}/promo`, { code: "SAVE10" });
        expect(save.status).toBe(200);
        expect(save.body).toMatchObject({ promo: "SAVE10", subtotal: 2400, discount: 240, total: 2160 });
        const b = await newCart();
        expect((await addItem(b, "MUG-1", 2)).status).toBe(201);
        const five = await api("POST", `/api/carts/${b}/promo`, { code: "FIVEOFF" });
        expect(five.status).toBe(200);
        expect(five.body).toMatchObject({ promo: "FIVEOFF", subtotal: 2400, discount: 500, total: 1900 });
    });
});
