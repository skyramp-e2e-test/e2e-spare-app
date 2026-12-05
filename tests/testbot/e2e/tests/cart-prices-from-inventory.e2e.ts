// Carts, promo codes and checkout priced from the product list the inventory service serves at GET /products.
// Started from a Skyramp integration draft (cart -> items -> promo -> checkout -> order).
import { expect } from "@playwright/test";
import { test, SkyrampClient, getBaseUrl, getResponseValue } from "@skyramp/skyramp";

// URL for test requests
const URL_api = getBaseUrl("SKYRAMP_TEST_SERVICE_URL_API", "http://localhost:3000");
const URL_inventory = getBaseUrl("SKYRAMP_TEST_SERVICE_URL_INVENTORY", "http://localhost:4000");

type Product = { name: string; price: number };
type Line = { sku: string; name: string; qty: number };

const client = new SkyrampClient();

async function send(url: string, method: string, path: string, body?: unknown, pathParams?: Record<string, string>) {
    const response = await client.sendRequest({
        url,
        path,
        method,
        body: body === undefined ? undefined : JSON.stringify(body),
        headers: body === undefined ? undefined : { "content-type": "application/json" },
        pathParams,
    });
    const text = (response as unknown as { responseBody?: string }).responseBody;
    return { status: response.statusCode as number, body: text ? JSON.parse(text) : null, response };
}

async function inventoryProducts(): Promise<Record<string, Product>> {
    const r = await send(URL_inventory, "GET", "/products");
    expect(r.status).toBe(200);
    return r.body.products;
}

async function newCart(): Promise<string> {
    const r = await send(URL_api, "POST", "/api/carts", {});
    expect(r.status).toBe(201);
    const id = getResponseValue(r.response, "id") as string;
    expect(id).not.toBeNull();
    return id;
}

const addItem = (cartId: string, item: unknown) => send(URL_api, "POST", "/api/carts/{carts}/items", item, { carts: cartId });
const getCart = (cartId: string) => send(URL_api, "GET", "/api/carts/{carts}", undefined, { carts: cartId });
const applyPromo = (cartId: string, code: string) => send(URL_api, "POST", "/api/carts/{carts}/promo", { code }, { carts: cartId });

test.describe("cart prices from the inventory product list", () => {
    test.setTimeout(30000);

    test("inventory serves the product list with names and prices in cents", async () => {
        const r = await send(URL_inventory, "GET", "/products");
        expect(r.status).toBe(200);
        expect(r.body).toEqual({
            products: {
                "MUG-1": { name: "Mug", price: 1200 },
                "TEE-1": { name: "T-shirt", price: 2500 },
                "CAP-1": { name: "Cap", price: 1800 },
            },
        });
        for (const p of Object.values(r.body.products as Record<string, Product>)) {
            expect(typeof p.name).toBe("string");
            expect(Number.isInteger(p.price) && p.price > 0).toBe(true);
        }
    });

    test("each product inventory lists has a stock level", async () => {
        const products = await inventoryProducts();
        expect(Object.keys(products).sort()).toEqual(["CAP-1", "MUG-1", "TEE-1"]);
        for (const sku of Object.keys(products)) {
            const r = await send(URL_inventory, "GET", "/stock/{sku}", undefined, { sku });
            expect(r.status).toBe(200);
            expect(r.body.sku).toBe(sku);
            expect(Number.isInteger(r.body.available)).toBe(true);
        }
    });

    test("cart subtotal and total use the prices inventory serves", async () => {
        const products = await inventoryProducts();
        const cartId = await newCart();

        const first = await addItem(cartId, { sku: "MUG-1", qty: 2 });
        expect(first.status).toBe(201);

        const second = await addItem(cartId, { sku: "TEE-1", qty: 1 });
        expect(second.status).toBe(201);
        const expected = 2 * products["MUG-1"].price + products["TEE-1"].price;
        expect(expected).toBe(4900);
        expect(second.body.items).toEqual([
            { sku: "MUG-1", name: products["MUG-1"].name, qty: 2 },
            { sku: "TEE-1", name: products["TEE-1"].name, qty: 1 },
        ]);
        expect(second.body.subtotal).toBe(expected);
        expect(second.body.discount).toBe(0);
        expect(second.body.total).toBe(expected);

        const read = await getCart(cartId);
        expect(read.status).toBe(200);
        expect(read.body).toEqual(second.body);
        expect(read.body.subtotal).toBe(4900);
        expect(read.body.total).toBe(4900);
    });

    test("every product inventory lists can be added to a cart", async () => {
        const products = await inventoryProducts();
        const skus = Object.keys(products);
        expect(skus.sort()).toEqual(["CAP-1", "MUG-1", "TEE-1"]);
        const cartId = await newCart();
        for (const sku of skus) {
            const r = await addItem(cartId, { sku, qty: 1 });
            expect(r.status, `adding ${sku}`).toBe(201);
            expect(r.body.items.map((i: Line) => i.sku)).toContain(sku);
        }
        const read = await getCart(cartId);
        expect(read.status).toBe(200);
        expect(read.body.items.map((i: Line) => i.sku).sort()).toEqual(["CAP-1", "MUG-1", "TEE-1"]);
        const sum = skus.reduce((s, sku) => s + products[sku].price, 0);
        expect(sum).toBe(5500);
        expect(read.body.subtotal).toBe(sum);
    });

    test("a sku the inventory product list does not hold is refused and the cart stays empty", async () => {
        const cartId = await newCart();
        for (const item of [{ sku: "NOPE-1", qty: 1 }, { sku: "mug-1", qty: 1 }, { qty: 1 }]) {
            const r = await addItem(cartId, item);
            expect(r.status, JSON.stringify(item)).toBe(404);
            expect(r.body).toEqual({ error: "unknown sku" });
        }
        const read = await getCart(cartId);
        expect(read.body.items).toEqual([]);
        expect(read.body.subtotal).toBe(0);
        expect(read.body.total).toBe(0);
    });

    test("a new cart line carries the product name from inventory", async () => {
        const products = await inventoryProducts();
        const cartId = await newCart();
        const r = await addItem(cartId, { sku: "TEE-1", qty: 1 });
        expect(r.status).toBe(201);
        expect(products["TEE-1"].name).toBe("T-shirt");
        expect(r.body.items).toEqual([{ sku: "TEE-1", name: products["TEE-1"].name, qty: 1 }]);
        const read = await getCart(cartId);
        expect(read.body.items).toEqual([{ sku: "TEE-1", name: "T-shirt", qty: 1 }]);
    });

    test("adding more of a sku already in the cart adds to its one line and keeps its name", async () => {
        const products = await inventoryProducts();
        const cartId = await newCart();
        expect((await addItem(cartId, { sku: "MUG-1", qty: 1 })).status).toBe(201);
        const r = await addItem(cartId, { sku: "MUG-1", qty: 2 });
        expect(r.status).toBe(201);
        expect(r.body.items).toEqual([{ sku: "MUG-1", name: products["MUG-1"].name, qty: 3 }]);
        expect(r.body.items[0].name).toBe("Mug");
        expect(r.body.subtotal).toBe(3600);
    });

    test("a line removed and added again has the product name", async () => {
        const cartId = await newCart();
        expect((await addItem(cartId, { sku: "MUG-1", qty: 1 })).status).toBe(201);
        const del = await send(URL_api, "DELETE", "/api/carts/{carts}/items/{sku}", undefined, { carts: cartId, sku: "MUG-1" });
        expect(del.status).toBe(200);
        expect(del.body.items).toEqual([]);
        expect(del.body.subtotal).toBe(0);
        const again = await addItem(cartId, { sku: "MUG-1", qty: 1 });
        expect(again.status).toBe(201);
        expect(again.body.items).toEqual([{ sku: "MUG-1", name: "Mug", qty: 1 }]);
        expect(again.body.subtotal).toBe(1200);
    });

    test("a placed order keeps the product name on its lines", async () => {
        const cartId = await newCart();
        expect((await addItem(cartId, { sku: "MUG-1", qty: 1 })).status).toBe(201);
        const order = await send(URL_api, "POST", "/api/checkout", { cartId });
        expect(order.status).toBe(201);
        expect(order.body.items).toEqual([{ sku: "MUG-1", name: "Mug", qty: 1 }]);
        expect(order.body.subtotal).toBe(1200);
        expect(order.body.total).toBe(1200);
        const read = await send(URL_api, "GET", "/api/orders/{orders}", undefined, { orders: order.body.id });
        expect(read.status).toBe(200);
        expect(read.body).toEqual(order.body);
    });

    test("a percent promo code discounts the subtotal from the loaded prices", async () => {
        const cartId = await newCart();
        expect((await addItem(cartId, { sku: "TEE-1", qty: 2 })).status).toBe(201);
        const r = await applyPromo(cartId, "SAVE10");
        expect(r.status).toBe(200);
        expect(r.body.promo).toBe("SAVE10");
        expect(r.body.subtotal).toBe(5000);
        expect(r.body.discount).toBe(500);
        expect(r.body.total).toBe(4500);
    });
});
