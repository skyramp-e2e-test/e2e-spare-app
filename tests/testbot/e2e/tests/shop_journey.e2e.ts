import { test, expect } from "@playwright/test";
import { newSkyrampPlaywrightPage } from "@skyramp/skyramp";
import { ShopPage } from "../pages/shop-page";

test("open the shop, see the stock-levels heading, and add an item", async ({ page }) => {
  page = newSkyrampPlaywrightPage(page);
  const shop = new ShopPage(page);
  const name = `Lamp-testbot-${Date.now()}`;
  let before: string[] = [];

  await test.step("1. open the shop page", async () => {
    const loaded = shop.itemsLoaded();
    await page.goto("/");
    const items = await loaded;
    await expect.soft(shop.heading).toHaveText("Shop · stock levels", { useInnerText: true });
    await expect.soft(shop.headingNamedShop).toHaveCount(0);
    await expect.soft(shop.alert).toHaveText("");
    expect.soft(items.status(), "GET /api/items loads the stored items").toBe(200);
    before = await shop.itemNames();
  });

  await test.step("2. add an item by name", async () => {
    await shop.nameInput.fill(name);
    const posted = page.waitForResponse((r) => r.url().endsWith("/api/items") && r.request().method() === "POST");
    const reloaded = shop.itemsLoaded();
    await shop.addButton.click();
    const post = await posted;
    expect.soft(post.request().postDataJSON()).toEqual({ name });
    expect.soft(post.status()).toBe(201);
    await reloaded;
    await expect.soft(shop.listItems.filter({ hasText: name })).toHaveCount(1);
    // The new item is at the end of the list.
    await expect.soft.poll(async () => (await shop.itemNames()).at(-1)).toBe(name);
    await expect.soft(shop.alert).toHaveText("");
  });

  await test.step("3. reload the page", async () => {
    await shop.page.reload();
    await expect.soft(shop.heading).toHaveText("Shop · stock levels", { useInnerText: true });
    await expect.soft(shop.headingNamedShop).toHaveCount(0);
    // Every item stored before keeps its place, and the new item comes after them, last.
    await expect
      .poll(async () => (await shop.itemNames()).slice(0, before.length + 1))
      .toEqual([...before, name]);
    await expect.poll(async () => (await shop.itemNames()).at(-1)).toBe(name);
    await expect(shop.alert).toHaveText("");
  });
});
