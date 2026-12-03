// Journey: open the shop, see it is about stock levels, and add an item; the heading and the item survive a reload.
import { test, expect, getBaseUrl, checkRequestPayload, newSkyrampPlaywrightPage } from "@skyramp/skyramp";

const baseUrl = getBaseUrl("SKYRAMP_TEST_BASE_URL", "http://localhost:8080");
const HEADING = "Shop · stock levels";

test("open the shop, see it names stock levels, add an item and keep both after reload", async ({ page }) => {
    test.setTimeout(60000);
    page.setDefaultTimeout(15000);
    page = newSkyrampPlaywrightPage(page);

    const name = `testbot-journey-Lamp-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
    const h1 = page.getByRole("heading", { level: 1 });
    const list = page.getByRole("list");
    const items = list.getByRole("listitem");
    const newItem = items.filter({ hasText: name });
    const alert = page.getByRole("alert");

    await test.step("1. open the shop page and see the stock-levels heading", async () => {
        const listLoaded = page.waitForResponse((r) => r.url().endsWith("/api/items") && r.request().method() === "GET");
        await page.goto(`${baseUrl}/`);
        await expect.soft(h1).toHaveCount(1);
        await expect.soft(h1).toHaveText(HEADING);
        const loaded = await listLoaded;
        expect.soft(loaded.status(), "GET /api/items status").toBe(200);
        await expect.soft(alert).toHaveText("");
    });

    await test.step("2. add an item with a unique name", async () => {
        await page.getByLabel("Name").fill(name);
        const posted = page.waitForResponse((r) => r.url().endsWith("/api/items") && r.request().method() === "POST");
        const reloaded = page.waitForResponse((r) => r.url().endsWith("/api/items") && r.request().method() === "GET");
        await page.getByRole("button", { name: "Add" }).click();
        const response = await posted;
        checkRequestPayload(response.request().postDataJSON(), { name });
        expect.soft(response.status(), "POST /api/items status").toBe(201);
        const body = await response.json();
        expect.soft(body.name).toBe(name);
        expect.soft(typeof body.id).toBe("number");
        await reloaded;
        await expect.soft(newItem).toHaveCount(1);
        // Order is what this checks: the list ends with the item just added.
        await expect.soft(list).toHaveText(new RegExp(`${name}\\s*$`));
        await expect.soft(alert).toHaveText("");
    });

    await test.step("3. reload and see the heading and the new item still there", async () => {
        const listLoaded = page.waitForResponse((r) => r.url().endsWith("/api/items") && r.request().method() === "GET");
        await page.reload();
        await listLoaded;
        await expect.soft(h1).toHaveCount(1);
        await expect.soft(h1).toHaveText(HEADING);
        await expect.soft(page.getByRole("heading", { name: "Shop", exact: true })).toHaveCount(0);
        await expect.soft(page).toHaveTitle("Shop");
        await expect.soft(page.getByLabel("Name")).toBeVisible();
        await expect.soft(page.getByRole("button", { name: "Add" })).toBeVisible();
        await expect.soft(newItem).toHaveCount(1);
        await expect.soft(list).toHaveText(new RegExp(`${name}\\s*$`));
        await expect.soft(alert).toHaveText("");
    });
});
