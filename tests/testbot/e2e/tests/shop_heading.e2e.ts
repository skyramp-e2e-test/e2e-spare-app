// Browser tests of the shop page heading ("Shop · stock levels") and of a shopper adding an item.
// Recorded with the Skyramp walk helper, then strengthened to the requirement.
import { test, expect, getBaseUrl, newSkyrampPlaywrightPage } from "@skyramp/skyramp";
import type { Page } from "@playwright/test";

const pageTimeout = 15000;

// URL for test requests
const baseUrl = getBaseUrl("SKYRAMP_TEST_BASE_URL", "http://localhost:8080");

const HEADING = "Shop · stock levels";

test.use({
    viewport: { width: 1280, height: 900 },
});

// The shop page's only h1 reads exactly "Shop · stock levels"; the old "Shop" heading is gone.
async function expectStockLevelsHeading(page: Page) {
    const h1 = page.getByRole("heading", { level: 1 });
    await expect(h1).toHaveCount(1);
    await expect(h1).toHaveText(HEADING);
    await expect(page.getByRole("heading", { name: HEADING, exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Shop", exact: true })).toHaveCount(0);
    await expect(page.getByText("Â·")).toHaveCount(0);
}

test("shop page shows the single main heading Shop · stock levels", async ({ page }) => {
    test.setTimeout(60000);
    page.setDefaultTimeout(pageTimeout);
    // Wrap playwright page with Skyramp page
    page = newSkyrampPlaywrightPage(page);

    await page.goto(`${baseUrl}/`);
    await expect(page.getByRole("heading", { exact: true, name: HEADING })).toContainText(HEADING);
    await expectStockLevelsHeading(page);
});

test("shopper opens the shop, sees the stock-levels heading, adds an item and still sees it after reload", async ({ page }) => {
    test.setTimeout(90000);
    page.setDefaultTimeout(pageTimeout);
    // Wrap playwright page with Skyramp page
    page = newSkyrampPlaywrightPage(page);

    // Created items are named with this prefix so .skyramp/cleanup/delete-journey-items.sh can find them;
    // the API has no delete route.
    const itemName = `Lamp-e2e-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
    const list = page.locator("#list").getByRole("listitem");
    const errorLine = page.getByRole("alert");
    let before: string[] = [];

    await test.step("1. open the shop page", async () => {
        const items = page.waitForResponse((r) => r.url().endsWith("/api/items") && r.request().method() === "GET");
        await page.goto(`${baseUrl}/`);
        await expect.soft(page.getByRole("heading", { name: HEADING, exact: true })).toBeVisible();
        await expectStockLevelsHeading(page);
        const itemsResponse = await items;
        expect.soft(itemsResponse.status(), "GET /api/items lists the saved items").toBe(200);
        const body = itemsResponse.ok() ? await itemsResponse.json() : { items: [] };
        const saved: string[] = (body.items ?? []).map((i: { name: string }) => i.name);
        await expect.soft(list).toHaveText(saved);
        before = await list.allTextContents();
        await expect.soft(errorLine).toHaveText("");
    });

    await test.step("2. add an item by name", async () => {
        await page.getByLabel("Name").fill(itemName);
        const created = page.waitForResponse((r) => r.url().endsWith("/api/items") && r.request().method() === "POST");
        await page.getByRole("button", { name: "Add" }).click();
        const createdResponse = await created;
        expect.soft(createdResponse.status()).toBe(201);
        expect.soft(createdResponse.request().postDataJSON()).toEqual({ name: itemName });
        await expect.soft(list).toHaveText([...before, itemName]);
        await expect.soft(errorLine).toHaveText("");
    });

    await test.step("3. reload the page", async () => {
        await page.reload();
        await expectStockLevelsHeading(page);
        // every item that was there before, in the same order, then the new item last
        await expect(list).toHaveText([...before, itemName]);
        await expect(list).toHaveCount(before.length + 1);
        await expect(errorLine).toHaveText("");
    });
});
