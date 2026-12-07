// Items page hint: the hint under the Items heading, and the rest of the page (sign-in status,
// add-item form, list) still working with it. Drafted with the Skyramp walk helper.
import { test, expect, checkRequestPayload, newSkyrampPlaywrightPage } from "@skyramp/skyramp";
import type { Locator, Page } from "@playwright/test";

const baseUrl =
  process.env.SKYRAMP_TEST_SERVICE_URL_UI || process.env.SKYRAMP_TEST_BASE_URL || "http://localhost:3000";
const HINT = "Add an item to start your list.";

// The seeded test user's credentials come from the environment only.
function credentials(): { username: string; password: string } {
  const username = process.env.SKYRAMP_UI_USERNAME;
  const password = process.env.SKYRAMP_UI_PASSWORD;
  if (!username || !password) {
    throw new Error("SKYRAMP_UI_USERNAME and SKYRAMP_UI_PASSWORD must be set to sign in");
  }
  return { username, password };
}

function itemsPage(page: Page) {
  return {
    heading: page.getByRole("heading", { name: "Items", exact: true }),
    hint: page.getByTestId("items-hint"),
    userStatus: page.getByTestId("user-status"),
    newItem: page.getByLabel("New item"),
    addItem: page.getByRole("button", { name: "Add item" }),
    items: page.getByTestId("item"),
    error: page.getByTestId("item-error"),
  };
}

async function signIn(page: Page, username: string, password: string) {
  await page.goto(`${baseUrl}/login`);
  await page.getByLabel("Email").fill(username);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/items$/);
}

// True when `a` comes before `b` in document order.
async function precedes(a: Locator, b: Locator): Promise<boolean> {
  const bHandle = await b.elementHandle();
  return a.evaluate(
    (el, other) => Boolean(other && el.compareDocumentPosition(other as Node) & Node.DOCUMENT_POSITION_FOLLOWING),
    bHandle,
  );
}

const uniqueName = (prefix: string) => `${prefix} ${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

// Tests in this file run one after another: the add-item checks read the last list entry.
test.describe("Items page hint", () => {
  test.beforeEach(async ({ page }) => {
    page.setDefaultTimeout(15000);
  });

  test("signed-in user sees the hint once between the Items heading and the sign-in status", async ({ page }) => {
    page = newSkyrampPlaywrightPage(page);
    const { username, password } = credentials();
    await signIn(page, username, password);
    const p = itemsPage(page);

    await expect(p.heading).toBeVisible();
    await expect(p.hint).toBeVisible();
    await expect(p.hint).toHaveText(HINT);
    await expect(p.hint).toHaveCount(1);
    await expect(p.userStatus).toHaveText(`Signed in as ${username}`);
    expect(await precedes(p.heading, p.hint)).toBe(true);
    expect(await precedes(p.hint, p.userStatus)).toBe(true);
  });

  test("signed-out visitor sees the hint and the not-signed-in status", async ({ page }) => {
    page = newSkyrampPlaywrightPage(page);
    await page.goto(`${baseUrl}/items`);
    const p = itemsPage(page);

    await expect(p.hint).toHaveText(HINT);
    await expect(p.hint).toHaveCount(1);
    await expect(p.userStatus).toHaveText("You are not signed in.");
  });

  test("adding an item through the form lists it last, clears the input and keeps it after a reload", async ({
    page,
  }) => {
    page = newSkyrampPlaywrightPage(page);
    const { username, password } = credentials();
    await signIn(page, username, password);
    const p = itemsPage(page);
    await expect(p.userStatus).toHaveText(`Signed in as ${username}`);
    // The list is loaded by the page script; let it finish before counting.
    await page.waitForLoadState("networkidle");
    const before = await p.items.allTextContents();

    const name = uniqueName("Hint form");
    await p.newItem.fill(name);
    const responsePromise = page.waitForResponse(
      (r) => r.url().endsWith("/api/items") && r.request().method() === "POST",
    );
    await p.addItem.click();
    const response = await responsePromise;
    checkRequestPayload(response.request().postDataJSON(), { name });
    expect(response.status()).toBe(201);

    // The new item is the last entry, after every earlier one (order is what this checks).
    await expect(p.items).toHaveText([...before, name]);
    await expect(p.newItem).toHaveValue("");
    await expect(p.error).toBeHidden();

    await page.goto(`${baseUrl}/items`);
    await expect(p.items).toHaveText([...before, name]);
  });

  test("journey: sign in, see the items hint, and add an item", async ({ page }) => {
    page = newSkyrampPlaywrightPage(page);
    const { username, password } = credentials();
    const p = itemsPage(page);
    const name = uniqueName("Hint walk");
    let before: string[] = [];

    await test.step("1. sign in at /login and land on /items", async () => {
      await page.goto(`${baseUrl}/login`);
      await page.getByLabel("Email").fill(username);
      await page.getByLabel("Password").fill(password);
      await page.getByRole("button", { name: "Sign in" }).click();
      await expect(page).toHaveURL(/\/items$/);
      await expect(p.heading).toBeVisible();
    });

    await test.step("2. read the hint, the sign-in status and the list", async () => {
      await expect.soft(p.hint).toHaveText(HINT);
      await expect.soft(p.hint).toHaveCount(1);
      expect.soft(await precedes(p.heading, p.hint)).toBe(true);
      expect.soft(await precedes(p.hint, p.userStatus)).toBe(true);
      await expect.soft(p.userStatus).toHaveText(`Signed in as ${username}`);
      await page.waitForLoadState("networkidle");
      before = await p.items.allTextContents();
    });

    await test.step("3. add a new item through the form", async () => {
      await p.newItem.fill(name);
      const responsePromise = page.waitForResponse(
        (r) => r.url().endsWith("/api/items") && r.request().method() === "POST",
      );
      await p.addItem.click();
      const response = await responsePromise;
      checkRequestPayload(response.request().postDataJSON(), { name });
      expect.soft(response.status()).toBe(201);
      await expect.soft(p.items).toHaveText([...before, name]);
      await expect.soft(p.newItem).toHaveValue("");
      await expect.soft(p.error).toBeHidden();
    });

    await test.step("4. reload /items and find the item still listed last", async () => {
      await page.reload();
      await expect(p.heading).toBeVisible();
      await expect(p.userStatus).toHaveText(`Signed in as ${username}`);
      await expect(p.items).toHaveText([...before, name]);
      await expect(p.newItem).toHaveValue("");
      await expect(p.error).toBeHidden();
    });
  });
});
