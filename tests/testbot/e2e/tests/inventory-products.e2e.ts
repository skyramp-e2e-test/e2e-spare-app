// The inventory service's product list, the API's source of names and prices.
// Started from a Skyramp contract draft (GET /products).
import { test, expect } from "@playwright/test";
import { INVENTORY_URL, send } from "../support/shop-api";

const PRODUCTS = {
  "MUG-1": { name: "Mug", price: 1200 },
  "TEE-1": { name: "T-shirt", price: 2500 },
  "CAP-1": { name: "Cap", price: 1800 },
};

test("GET /products lists each product with its name and price in cents", async () => {
  const reply = await send(INVENTORY_URL, "GET", "/products");
  expect(reply.status).toBe(200);
  expect(reply.body).toEqual({ products: PRODUCTS });
  for (const product of Object.values(reply.body.products) as { price: number }[]) {
    expect(Number.isInteger(product.price)).toBe(true);
  }
});

test("GET /products ignores a query string", async () => {
  const reply = await send(INVENTORY_URL, "GET", "/products", { queryParams: { x: "1" } });
  expect(reply.status).toBe(200);
  expect(reply.body).toEqual({ products: PRODUCTS });
});
