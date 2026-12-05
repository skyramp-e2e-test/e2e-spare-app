// Shop API promo codes and item removal, priced from the product list the API loads from inventory.
// Started from a Skyramp integration draft (create cart, add MUG-1 x2, apply SAVE10, remove MUG-1).
// Carts live in the API's memory and the API has no route that deletes one, so nothing is cleaned up.
import { test, SkyrampClient, getResponseValue } from "@skyramp/skyramp";
import assert from "assert";
import { API_URL, addItem, newCart, send } from "../support/shop-api";

const applyPromo = (client: SkyrampClient, cartId: string, code: string) =>
    send(client, API_URL, "POST", `/api/carts/${cartId}/promo`, { code });

test("promo discounts apply to the inventory-priced subtotal", async () => {
    const client = new SkyrampClient();

    const cartsPostResponse = await client.sendRequest({ url: API_URL, path: "/api/carts", method: "POST", body: `{}` });
    assert.strictEqual(cartsPostResponse.statusCode, 201, "status code");
    const cartId = getResponseValue(cartsPostResponse, "id") as string;
    assert.strictEqual((await addItem(client, cartId, { sku: "MUG-1", qty: 2 })).status, 201);

    const promoPostResponse = await client.sendRequest({
        url: API_URL,
        path: "/api/carts/{carts}/promo",
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: `{ "code": "SAVE10" }`,
        pathParams: { carts: cartId },
    });
    assert.strictEqual(promoPostResponse.statusCode, 200, "status code");
    const saved = JSON.parse(promoPostResponse.responseBody as string);
    assert.strictEqual(saved.promo, "SAVE10");
    assert.strictEqual(saved.subtotal, 2400);
    assert.strictEqual(saved.discount, 240);
    assert.strictEqual(saved.total, 2160);

    const capCart = await newCart(client);
    assert.strictEqual((await addItem(client, capCart, { sku: "CAP-1", qty: 1 })).status, 201);
    const fiveoff = await applyPromo(client, capCart, "FIVEOFF");
    assert.strictEqual(fiveoff.status, 200);
    assert.strictEqual(fiveoff.body.subtotal, 1800);
    assert.strictEqual(fiveoff.body.discount, 500);
    assert.strictEqual(fiveoff.body.total, 1300);
});
