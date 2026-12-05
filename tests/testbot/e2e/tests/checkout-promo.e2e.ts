// Checkout page promo code: SAVE10 takes 10% off the order total; other codes are reported unknown.
// The cart is in-memory and shared by everything that talks to the store, so each test reads the whole cart
// right before it opens the page and computes the expected totals from every item in it.
import { test, expect, newSkyrampPlaywrightPage } from "@skyramp/skyramp";
import type { APIRequestContext, Page } from "@playwright/test";

const baseUrl = process.env.SKYRAMP_TEST_SERVICE_URL_STORE || process.env.SKYRAMP_TEST_BASE_URL || "http://localhost:3000";
const runId = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;

const money = (cents: number) => "$" + (cents / 100).toFixed(2);
const discounted = (sum: number) => "$" + (Math.round(sum * 0.9) / 100).toFixed(2);

async function addToCart(request: APIRequestContext, name: string, price: number) {
  const res = await request.post(`${baseUrl}/api/cart`, { data: { name, price } });
  expect(res.status()).toBe(201);
}

async function cartSum(request: APIRequestContext): Promise<number> {
  const res = await request.get(`${baseUrl}/api/cart`);
  expect(res.status()).toBe(200);
  const { items } = (await res.json()) as { items: { name: string; price: number }[] };
  return items.reduce((s, i) => s + i.price, 0);
}

function checkoutPage(page: Page) {
  return {
    promo: page.getByLabel("Promo code"),
    note: page.locator("#promo-note"),
    total: page.locator("#total"),
    pay: page.getByRole("button", { name: "Place order" }),
    status: page.getByRole("status"),
  };
}

async function openCheckout(page: Page, fullTotal: string) {
  await page.goto(`${baseUrl}/checkout`);
  const c = checkoutPage(page);
  await expect(c.total).toHaveText(fullTotal);
  await expect(c.promo).toBeVisible();
  await expect(c.promo).toHaveValue("");
  return c;
}

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ request }) => {
  await addToCart(request, `Widget ${runId}`, 1000);
  await addToCart(request, `Gadget ${runId}`, 2500);
});

test.beforeEach(async ({ page }) => {
  page.setDefaultTimeout(10000);
});

test("SAVE10 takes 10% off the shown total and notes the discount without a reload", async ({ page, request }) => {
  page = newSkyrampPlaywrightPage(page);
  const sum = await cartSum(request);
  const c = await openCheckout(page, money(sum));
  await expect(c.note).toHaveText("");
  let reloaded = false;
  page.on("framenavigated", (f) => { if (f === page.mainFrame()) reloaded = true; });
  await c.promo.pressSequentially("SAVE10");
  await expect(c.total).toHaveText(discounted(sum));
  await expect(c.note).toHaveText("10% off applied");
  expect(reloaded).toBe(false);
  await expect(c.promo).toHaveValue("SAVE10");
});

test("promo code is matched regardless of letter case and surrounding spaces", async ({ page, request }) => {
  page = newSkyrampPlaywrightPage(page);
  const sum = await cartSum(request);
  const c = await openCheckout(page, money(sum));
  await c.promo.pressSequentially("  save10 ");
  await expect(c.total).toHaveText(discounted(sum));
  await expect(c.note).toHaveText("10% off applied");
});

test("unknown and near-miss codes are reported unknown and leave the full total", async ({ page, request }) => {
  page = newSkyrampPlaywrightPage(page);
  const sum = await cartSum(request);
  const c = await openCheckout(page, money(sum));
  await c.promo.pressSequentially("SAVE100");
  await expect(c.note).toHaveText("Unknown code");
  await expect(c.total).toHaveText(money(sum));
  await c.promo.fill("");
  await c.promo.pressSequentially("SAVE1");
  await expect(c.promo).toHaveValue("SAVE1");
  await expect(c.note).toHaveText("Unknown code");
  await expect(c.total).toHaveText(money(sum));
});

test("clearing or changing the code undoes the discount", async ({ page, request }) => {
  page = newSkyrampPlaywrightPage(page);
  const sum = await cartSum(request);
  const c = await openCheckout(page, money(sum));
  await expect(c.note).toHaveText("");
  await c.promo.pressSequentially("SAVE10");
  await expect(c.total).toHaveText(discounted(sum));
  await expect(c.note).toHaveText("10% off applied");
  await c.promo.fill("");
  await expect(c.total).toHaveText(money(sum));
  await expect(c.note).toHaveText("");
  await c.promo.pressSequentially("SAVE10");
  await expect(c.total).toHaveText(discounted(sum));
  await c.promo.press("X");
  await expect(c.promo).toHaveValue("SAVE10X");
  await expect(c.total).toHaveText(money(sum));
  await expect(c.note).toHaveText("Unknown code");
});

test("discounted total is rounded to a whole cent", async ({ page, request }) => {
  page = newSkyrampPlaywrightPage(page);
  // Add an item that makes the cart sum end in 5 cents, so 90% of it has a half cent.
  const before = await cartSum(request);
  await addToCart(request, `Odd ${runId}`, 1000 + ((15 - (before % 10)) % 10));
  const sum = await cartSum(request);
  expect(sum % 10).toBe(5);
  const c = await openCheckout(page, money(sum));
  await c.promo.pressSequentially("SAVE10");
  await expect(c.note).toHaveText("10% off applied");
  await expect(c.total).toHaveText(discounted(sum));
  await expect(c.total).toHaveText(/^\$\d+\.\d{2}$/);
});

test("placing the order still works with a promo code entered", async ({ page, request }) => {
  page = newSkyrampPlaywrightPage(page);
  const sum = await cartSum(request);
  const c = await openCheckout(page, money(sum));
  await c.promo.pressSequentially("SAVE10");
  await expect(c.total).toHaveText(discounted(sum));
  await expect(c.status).toHaveText("");
  await c.pay.click();
  await expect(c.status).toHaveText("Order placed");
  await expect(c.total).toHaveText(discounted(sum));
  await expect(c.note).toHaveText("10% off applied");
});

test("rapid typing ends on the last typed code, with no stale discount", async ({ page, request }) => {
  page = newSkyrampPlaywrightPage(page);
  const sum = await cartSum(request);
  const c = await openCheckout(page, money(sum));
  await c.promo.pressSequentially("SAVE10");
  await c.promo.press("Backspace");
  await expect(c.promo).toHaveValue("SAVE1");
  await page.waitForLoadState("networkidle");
  await expect(c.total).toHaveText(money(sum));
  await expect(c.note).toHaveText("Unknown code");
});

test("shopper applies a promo code at checkout and places the order", async ({ page, request }) => {
  page = newSkyrampPlaywrightPage(page);
  const sum = await cartSum(request);
  const c = checkoutPage(page);

  await test.step("1. open the store and follow the Checkout link", async () => {
    await page.goto(`${baseUrl}/`);
    await page.getByRole("link", { name: "Checkout" }).click();
    await expect.soft(page).toHaveURL(/\/checkout$/);
    await expect.soft(page.getByRole("heading", { name: "Checkout" })).toBeVisible();
    await expect.soft(page.locator("#cart").getByText(`Widget ${runId} - $10.00`)).toBeVisible();
    await expect.soft(page.locator("#cart").getByText(`Gadget ${runId} - $25.00`)).toBeVisible();
    await expect.soft(c.total).toHaveText(money(sum));
    await expect.soft(c.note).toHaveText("");
  });

  await test.step("2. type SAVE10 into the promo code field", async () => {
    await c.promo.pressSequentially("SAVE10");
    await expect.soft(c.total).toHaveText(discounted(sum));
    await expect.soft(c.note).toHaveText("10% off applied");
  });

  await test.step("3. replace the code with an unknown code", async () => {
    await c.promo.fill("");
    await c.promo.pressSequentially("BOGUS");
    await expect.soft(c.note).toHaveText("Unknown code");
    await expect.soft(c.total).toHaveText(money(sum));
  });

  await test.step("4. re-enter save10 in lower case and place the order", async () => {
    await c.promo.fill("");
    await c.promo.pressSequentially("save10");
    await expect.soft(c.total).toHaveText(discounted(sum));
    await c.pay.click();
    await expect.soft(c.status).toHaveText("Order placed");
    await expect.soft(c.total).toHaveText(discounted(sum));
    await expect.soft(c.note).toHaveText("10% off applied");
  });
});
