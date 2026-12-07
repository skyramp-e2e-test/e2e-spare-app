// Journey: sign in, see the hint on the Items page, and add an item.
import { test, checkRequestPayload, expect, newSkyrampPlaywrightPage } from "@skyramp/skyramp";
import { baseUrl, uiCredentials } from "../support/sign-in";

const HINT = "Add an item to start your list.";
const pageTimeout = 15000;

test.use({ viewport: { width: 1280, height: 900 } });

test("sign in, see the hint on the Items page, and add an item", async ({ page }) => {
  test.setTimeout(60000);
  page.setDefaultTimeout(pageTimeout);
  page = newSkyrampPlaywrightPage(page);

  // POST /api/items has no delete route, so the item stays; its name is unique to this run.
  const name = `Hint walk ${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
  const { email, password } = uiCredentials();
  const items = page.getByTestId("items-list").getByTestId("item");
  let countBefore = 0;

  await test.step("1. sign in on /login", async () => {
    await page.goto(`${baseUrl}/login`);
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(`${baseUrl}/items`);
  });

  await test.step("2. read the Items page: heading, hint, status", async () => {
    await expect.soft(page.getByRole("heading", { name: "Items", level: 1 })).toBeVisible();
    await expect.soft(page.getByTestId("items-hint")).toHaveCount(1);
    await expect.soft(page.getByTestId("items-hint")).toBeVisible();
    await expect.soft(page.getByTestId("items-hint")).toHaveText(HINT);
    await expect.soft(page.getByTestId("user-status")).toHaveText(`Signed in as ${email}`);
    const [h1, hint, status] = await Promise.all([
      page.getByRole("heading", { name: "Items", level: 1 }), page.getByTestId("items-hint"), page.getByTestId("user-status"),
    ].map((el) => el.elementHandle()));
    const hintFollowsHeading = await page.evaluate(([a, b, c]) =>
      Boolean(a && b && c && a.nextElementSibling === b && b.nextElementSibling === c), [h1, hint, status]);
    // directly below the heading, directly above the status line
    expect.soft(hintFollowsHeading).toBe(true);
    // The list has finished loading once GET /api/items has answered.
    const listed = await (await page.request.get(`${baseUrl}/api/items`)).json();
    await expect(items).toHaveCount(listed.length);
    countBefore = listed.length;
  });

  await test.step("3. add an item", async () => {
    const expectedPayload = { name };
    await page.getByLabel("New item").fill(name);
    const responsePromise = page.waitForResponse(
      (r) => r.url().endsWith("/api/items") && r.request().method() === "POST");
    await page.getByRole("button", { name: "Add item" }).click();
    const response = await responsePromise;
    checkRequestPayload(response.request().postDataJSON(), expectedPayload);
    expect.soft(response.status()).toBe(201);

    await expect.soft(items).toHaveCount(countBefore + 1);
    await expect.soft.poll(async () => (await items.allInnerTexts()).at(-1)).toBe(name);
    await expect.soft(items.filter({ hasText: name })).toHaveCount(1);
    await expect.soft(page.getByLabel("New item")).toHaveValue("");
    await expect.soft(page.getByTestId("item-error")).toBeHidden();
  });

  await test.step("4. reload: the item is still the last entry", async () => {
    await page.reload();
    await expect(page.getByRole("heading", { name: "Items", level: 1 })).toBeVisible();
    await expect(page.getByTestId("user-status")).toHaveText(`Signed in as ${email}`);
    await expect(page.getByTestId("item-error")).toBeHidden();
    await expect(page.getByLabel("New item")).toHaveValue("");
    await expect.poll(async () => (await items.allInnerTexts()).at(-1)).toBe(name);
    await expect(items.filter({ hasText: name })).toHaveCount(1);
    expect(await items.count()).toBeGreaterThanOrEqual(countBefore + 1);
  });
});
