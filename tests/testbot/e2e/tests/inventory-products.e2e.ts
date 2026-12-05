// The inventory service's product list (GET /products), which the shop API loads at start.
import { test, SkyrampClient } from '@skyramp/skyramp';
import assert from 'assert';
import { INVENTORY_URL, send, available } from '../support/shop-client';

const PRODUCTS = {
    'MUG-1': { name: 'Mug', price: 1200 },
    'TEE-1': { name: 'T-shirt', price: 2500 },
    'CAP-1': { name: 'Cap', price: 1800 },
};

test('GET /products answers every product with its name and its price in cents', async () => {
    const client = new SkyrampClient();
    const r = await send(client, INVENTORY_URL, 'GET', '/products');
    assert.strictEqual(r.status, 200);
    assert.deepStrictEqual(r.body, { products: PRODUCTS });
    for (const p of Object.values(r.body.products) as { price: number }[]) assert.ok(Number.isInteger(p.price));
});

test('reading the product list leaves stock as it was', async () => {
    const client = new SkyrampClient();
    // TEE-1 and CAP-1: no other test checks them out, so a parallel checkout cannot move them.
    const before = [await available(client, 'TEE-1'), await available(client, 'CAP-1')];
    assert.strictEqual((await send(client, INVENTORY_URL, 'GET', '/products')).status, 200);
    assert.strictEqual((await send(client, INVENTORY_URL, 'GET', '/products')).status, 200);
    assert.deepStrictEqual([await available(client, 'TEE-1'), await available(client, 'CAP-1')], before);
});

test('POST /products is not served and the list is unchanged', async () => {
    const client = new SkyrampClient();
    const r = await send(client, INVENTORY_URL, 'POST', '/products', { products: {} });
    assert.strictEqual(r.status, 404);
    const after = await send(client, INVENTORY_URL, 'GET', '/products');
    assert.deepStrictEqual(after.body, { products: PRODUCTS });
});
