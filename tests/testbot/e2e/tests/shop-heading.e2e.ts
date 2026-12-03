// The shop page's h1 names stock levels: "Shop · stock levels" (U+00B7 middle dot) in place of "Shop".
// Items these tests add are named "heading-check-<run>"; the API has no delete route, so
// .skyramp/cleanup/delete-heading-check-items.sh removes them from the database.
import { test, expect, type Page } from "@playwright/test";
import { newSkyrampPlaywrightPage } from "@skyramp/skyramp";

const baseUrl = process.env.SKYRAMP_TEST_BASE_URL || "http://localhost:8080";
const HEADING = "Shop · stock levels";

type Item = { id: number; name: string; inStock: number };

function uniqueName(prefix: string): string {
  return `heading-check-${prefix}-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
}

function shopPage(page: Page) {
  return {
    heading: page.getByRole("heading", { level: 1 }),
    name: page.getByLabel("Name"),
    add: page.getByRole("button", { name: "Add" }),
    list: page.locator("#list").getByRole("listitem"),
    alert: page.getByRole("alert"),
  };
}

async function openShop(page: Page): Promise<Item[]> {
  const items = page.waitForResponse((r) => r.url().endsWith("/api/items") && r.request().method() === "GET");
  await page.goto(`${baseUrl}/`);
  const response = await items;
  expect(response.status()).toBe(200);
  return ((await response.json()) as { items: Item[] }).items;
}

async function expectHeading(page: Page) {
  const shop = shopPage(page);
  await expect(shop.heading).toHaveCount(1);
  await expect(shop.heading).toHaveText(HEADING, { useInnerText: true });
  await expect(page.getByRole("heading", { name: "Shop", exact: true })).toHaveCount(0);
}

test.use({ viewport: { width: 1280, height: 900 } });

test("shop page shows one h1 reading exactly Shop · stock levels", async ({ page }) => {
  page = newSkyrampPlaywrightPage(page);
  await page.goto(`${baseUrl}/`);
  const shop = shopPage(page);
  await expect(shop.heading).toHaveCount(1);
  // Exact text, U+00B7 decoded as UTF-8 (not "Â·"), and no heading reading just "Shop".
  await expect(shop.heading).toHaveText(HEADING, { useInnerText: true });
  expect(await shop.heading.textContent()).toBe("Shop · stock levels");
  await expect(page.getByText("Â·")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Shop", exact: true })).toHaveCount(0);
});

test("heading stays Shop · stock levels after the list loads, after Add and after reload", async ({ page }) => {
  page = newSkyrampPlaywrightPage(page);
  const shop = shopPage(page);
  const name = uniqueName("r1b");

  await test.step("list loads", async () => {
    await openShop(page);
    await expectHeading(page);
  });

  await test.step("add an item", async () => {
    await shop.name.fill(name);
    const post = page.waitForResponse((r) => r.url().endsWith("/api/items") && r.request().method() === "POST");
    await shop.add.click();
    const response = await post;
    expect(response.status()).toBe(201);
    expect(response.request().postDataJSON()).toEqual({ name });
    await expect(shop.list.filter({ hasText: name })).toHaveCount(1);
    await expectHeading(page);
  });

  await test.step("reload", async () => {
    await openShop(page);
    await expectHeading(page);
    await expect(shop.list.filter({ hasText: name })).toHaveCount(1);
  });
});

test("open the shop and add an item under the stock-levels heading", async ({ page }) => {
  page = newSkyrampPlaywrightPage(page);
  const shop = shopPage(page);
  const name = uniqueName("j1");
  let before: Item[] = [];

  await test.step("1. open the shop page", async () => {
    before = await openShop(page);
    await expect.soft(shop.heading).toHaveCount(1);
    await expect.soft(shop.heading).toHaveText(HEADING, { useInnerText: true });
    await expect.soft(shop.list).toHaveText(before.map((i) => i.name));
  });

  await test.step("2. type a unique name", async () => {
    await shop.name.fill(name);
    await expect.soft(shop.name).toHaveValue(name);
  });

  await test.step("3. click Add", async () => {
    const post = page.waitForResponse((r) => r.url().endsWith("/api/items") && r.request().method() === "POST");
    await shop.add.click();
    const response = await post;
    expect.soft(response.status()).toBe(201);
    expect.soft(response.request().postDataJSON()).toEqual({ name });
    await expect.soft(shop.list.filter({ hasText: name })).toHaveCount(1);
    await expect.soft(shop.alert).toHaveText("");
    await expect.soft(shop.heading).toHaveText(HEADING, { useInnerText: true });
  });

  await test.step("4. reload", async () => {
    await openShop(page);
    await expect.soft(shop.heading).toHaveCount(1);
    await expect.soft(shop.heading).toHaveText(HEADING, { useInnerText: true });
    // Every item listed before, in the same id order, then the added name last.
    await expect.soft(shop.list).toHaveText([...before.map((i) => i.name), name]);
    await expect.soft(shop.alert).toHaveText("");
    await expect.soft(shop.name).toHaveValue("");
  });
});
