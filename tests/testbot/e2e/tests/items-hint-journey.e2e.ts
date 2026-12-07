// Journey: sign in, read the hint on the Items page and add an item. Started from a Skyramp walk recording.
import { test, checkRequestPayload, expect, getBaseUrl, newSkyrampPlaywrightPage } from "@skyramp/skyramp";
import { uiLogin } from "../support/sign-in";

const baseUrl = getBaseUrl("SKYRAMP_TEST_BASE_URL", "http://localhost:3000");

test.use({ viewport: { width: 1280, height: 900 } });

test("sign in, read the hint on the Items page and add an item", async ({ page }) => {
  test.setTimeout(60000);
  page.setDefaultTimeout(15000);
  page = newSkyrampPlaywrightPage(page);
  const { email, password } = uiLogin();
  const name = `hint-journey-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
  const items = page.getByTestId("item");
  const hint = page.getByTestId("items-hint");
  let before: string[] = [];

  await test.step("1. open / and click Login in the navigation", async () => {
    await page.goto(`${baseUrl}/`);
    await page.getByTestId("nav-login").click();
    await expect(page).toHaveURL(`${baseUrl}/login`);
    await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
  });

  await test.step("2. sign in through the login form", async () => {
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(password);
    const listLoaded = page.waitForResponse((r) => r.url().endsWith("/api/items") && r.request().method() === "GET");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(`${baseUrl}/items`);
    await listLoaded;
  });

  await test.step("3. look at the Items page: heading, hint above the form, sign-in status", async () => {
    const heading = page.getByRole("heading", { level: 1, name: "Items" });
    const form = page.getByTestId("add-item-form");
    await expect.soft(heading).toBeVisible();
    await expect.soft(hint).toBeVisible();
    await expect.soft(hint).toHaveText("Add your first item below.");
    await expect.soft(page.getByTestId("user-status")).toHaveText(`Signed in as ${email}`);
    await expect.soft(form).toBeVisible();
    const headingBox = await heading.boundingBox();
    const hintBox = await hint.boundingBox();
    const formBox = await form.boundingBox();
    expect.soft(headingBox && hintBox && headingBox.y + headingBox.height <= hintBox.y).toBe(true);
    expect.soft(hintBox && formBox && hintBox.y + hintBox.height <= formBox.y).toBe(true);
    before = await items.allTextContents();
  });

  await test.step("4. add a new item through the form", async () => {
    await page.getByLabel("New item").fill(name);
    const created = page.waitForResponse((r) => r.url().endsWith("/api/items") && r.request().method() === "POST");
    await page.getByRole("button", { name: "Add item" }).click();
    const response = await created;
    checkRequestPayload(response.request().postDataJSON(), { name });
    expect.soft(response.status()).toBe(201);
    await expect.soft(items.filter({ hasText: name })).toHaveCount(1);
    // The order is what this checks: the new item is the last one listed.
    await expect.configure({ soft: true }).poll(async () => (await items.allTextContents()).at(-1)).toBe(name);
    await expect.soft(page.getByLabel("New item")).toHaveValue("");
    await expect.soft(page.getByTestId("item-error")).toBeHidden();
  });

  await test.step("5. reload /items: the item is still listed and the hint is still above the form", async () => {
    await page.reload();
    await expect(items.filter({ hasText: name })).toHaveCount(1);
    const after = await items.allTextContents();
    // Every earlier item is still there, and the new one comes after them all.
    expect(after.slice(0, before.length)).toEqual(before);
    expect(after.indexOf(name)).toBeGreaterThanOrEqual(before.length);
    await expect(hint).toBeVisible();
    await expect(hint).toHaveText("Add your first item below.");
    await expect(page.getByTestId("user-status")).toHaveText(`Signed in as ${email}`);
    await expect(page.getByLabel("New item")).toHaveValue("");
    await expect(page.getByTestId("item-error")).toBeHidden();
  });
});
