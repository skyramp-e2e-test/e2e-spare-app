// Contract tests for GET /api/items/{id}/price: the currency code check, USD answered directly,
// the rate carried by a converted price, and the answers that stay as they were.
// Started from a Skyramp contract test draft (skyramp generate contract rest, GET /api/items/{id}/price).
import { test, expect } from "@playwright/test";
import { SkyrampClient } from "@skyramp/skyramp";
import { URL, authHeaders, getPrice, seedWidgetId } from "../support/catalog-api";

const CODE_ERROR = { error: "currency must be a three-letter code" };

test.describe("price endpoint currency", () => {
  let client: SkyrampClient;
  let id: number;

  test.beforeEach(async () => {
    client = new SkyrampClient();
    id = await seedWidgetId(client);
  });

  test("a lower-case code is accepted and answered as the upper-case code", async () => {
    const lower = await getPrice(client, id, { currency: "eur" });
    const upper = await getPrice(client, id, { currency: "EUR" });
    expect(lower.statusCode).toBe(200);
    expect(lower.body).toEqual({ currency: "EUR", price: 9.2, rate: 0.92 });
    expect(upper.statusCode).toBe(200);
    expect(lower.body).toEqual(upper.body);
  });

  for (const code of ["EU", "E"]) {
    test(`a code shorter than three letters is refused: ${code}`, async () => {
      const response = await getPrice(client, id, { currency: code });
      expect(response.statusCode).toBe(400);
      expect(response.body).toEqual(CODE_ERROR);
    });
  }

  test("a code longer than three letters is refused", async () => {
    const response = await getPrice(client, id, { currency: "EURO" });
    expect(response.statusCode).toBe(400);
    expect(response.body).toEqual(CODE_ERROR);
  });

  for (const [label, code] of [["digit", "E1R"], ["symbol", "US$"], ["leading space", " EU"], ["trailing newline", "EU\n"]]) {
    test(`a three-character code with a ${label} is refused`, async () => {
      const response = await getPrice(client, id, { currency: code });
      expect(response.statusCode).toBe(400);
      expect(response.body).toEqual(CODE_ERROR);
    });
  }

  // The Skyramp client keeps one value per query key, so these query strings are sent as they are.
  for (const [label, query] of [["given twice", "currency=EUR&currency=GBP"], ["given as an object", "currency%5Ba%5D=EUR"]]) {
    test(`a currency ${label} is refused`, async () => {
      const response = await fetch(`${URL}/api/items/${id}/price?${query}`, { headers: authHeaders() });
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual(CODE_ERROR);
    });
  }

  for (const code of ["USD", "usd"]) {
    test(`USD is answered unconverted with rate 1: ${code}`, async () => {
      const response = await getPrice(client, id, { currency: code });
      expect(response.statusCode).toBe(200);
      expect(response.body).toEqual({ currency: "USD", price: 10, rate: 1 });
    });
  }

  test("a converted price carries the rate used", async () => {
    const response = await getPrice(client, id, { currency: "EUR" });
    expect(response.statusCode).toBe(200);
    expect(response.body).toEqual({ currency: "EUR", price: 9.2, rate: 0.92 });
  });

  test("the price is the stored cents times the rate returned, rounded to the cent", async () => {
    const gbp = await getPrice(client, id, { currency: "GBP" });
    expect(gbp.statusCode).toBe(200);
    expect(gbp.body).toEqual({ currency: "GBP", price: 7.9, rate: 0.79 });
    expect(gbp.body.price).toBe(Math.round(1000 * gbp.body.rate) / 100);

    const jpy = await getPrice(client, id, { currency: "JPY" });
    expect(jpy.statusCode).toBe(200);
    expect(jpy.body).toEqual({ currency: "JPY", price: 1512, rate: 151.2 });
    expect(jpy.body.price).toBe(Math.round(1000 * jpy.body.rate) / 100);

    const name = `Price rounding ${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const created = await client.sendRequest({
      url: URL,
      path: "/api/items",
      method: "POST",
      headers: { ...authHeaders(), "Content-Type": "application/json" },
      body: JSON.stringify({ name, priceCents: 199 }),
    });
    expect(created.statusCode).toBe(201);
    const product = JSON.parse(created.responseBody);
    expect(product).toMatchObject({ name, price_cents: 199 });

    const eur = await getPrice(client, product.id, { currency: "EUR" });
    expect(eur.statusCode).toBe(200);
    expect(eur.body).toEqual({ currency: "EUR", price: 1.83, rate: 0.92 });
    expect(eur.body.price).toBe(Math.round(199 * eur.body.rate) / 100);
  });

  test("no currency, or an empty one, still defaults to EUR", async () => {
    const none = await getPrice(client, id);
    expect(none.statusCode).toBe(200);
    expect(none.body).toEqual({ currency: "EUR", price: 9.2, rate: 0.92 });
    const empty = await fetch(`${URL}/api/items/${id}/price?currency=`, { headers: authHeaders() });
    expect(empty.status).toBe(200);
    expect(await empty.json()).toEqual({ currency: "EUR", price: 9.2, rate: 0.92 });
  });
});
