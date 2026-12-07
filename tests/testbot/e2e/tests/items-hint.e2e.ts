// Items page hint: the hint is shown under the heading and above the add-item form, and the rest of the page
// (sign-in status, adding an item) keeps working. Started from a Skyramp walk recording.
import { test, checkRequestPayload, expect, getBaseUrl, newSkyrampPlaywrightPage } from "@skyramp/skyramp";
import { signInThroughLoginForm } from "../support/sign-in";

const baseUrl = getBaseUrl("SKYRAMP_TEST_BASE_URL", "http://localhost:3000");

test.use({ viewport: { width: 1280, height: 900 } });

test.beforeEach(async ({ page }) => {
  page.setDefaultTimeout(15000);
});

test("signed-in user sees the add-item hint and the sign-in status on the Items page", async ({ page }) => {
  page = newSkyrampPlaywrightPage(page);
  const email = await signInThroughLoginForm(page, baseUrl);
  const hint = page.getByTestId("items-hint");
  await expect(hint).toBeVisible();
  await expect(hint).toHaveText("Add your first item below.");
  await expect(page.getByTestId("items-hint")).toHaveCount(1);
  await expect(page.getByTestId("user-status")).toHaveText(`Signed in as ${email}`);
});

test("hint sits under the Items heading and above the add-item form", async ({ page }) => {
  page = newSkyrampPlaywrightPage(page);
  await signInThroughLoginForm(page, baseUrl);
  const heading = page.getByRole("heading", { level: 1, name: "Items" });
  const hint = page.getByTestId("items-hint");
  const form = page.getByTestId("add-item-form");
  await expect(heading).toBeVisible();
  await expect(hint).toBeVisible();
  await expect(hint).toHaveText("Add your first item below.");
  await expect(form).toBeVisible();

  const headingBox = await heading.boundingBox();
  const hintBox = await hint.boundingBox();
  const formBox = await form.boundingBox();
  expect(headingBox).not.toBeNull();
  expect(hintBox).not.toBeNull();
  expect(formBox).not.toBeNull();
  expect(headingBox!.y + headingBox!.height).toBeLessThanOrEqual(hintBox!.y);
  expect(hintBox!.y + hintBox!.height).toBeLessThanOrEqual(formBox!.y);

  // Document order: h1 Items, then the hint, then the add-item form.
  const headingEl = await heading.elementHandle();
  const hintEl = await hint.elementHandle();
  const formEl = await form.elementHandle();
  const order = await page.evaluate(([h1, hintNode, formNode]) => {
    if (!h1 || !hintNode || !formNode) return null;
    return {
      hintAfterHeading: Boolean(h1.compareDocumentPosition(hintNode) & Node.DOCUMENT_POSITION_FOLLOWING),
      formAfterHint: Boolean(hintNode.compareDocumentPosition(formNode) & Node.DOCUMENT_POSITION_FOLLOWING),
    };
  }, [headingEl, hintEl, formEl] as const);
  expect(order).toEqual({ hintAfterHeading: true, formAfterHint: true });
});

test("adding an item still lists it, clears the input, hides the error and persists after reload", async ({ page }) => {
  page = newSkyrampPlaywrightPage(page);
  await signInThroughLoginForm(page, baseUrl);
  const name = `hint-journey-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
  const items = page.getByTestId("item");
  // Open the page again and wait for its list load, so the items there before this test adds one are known.
  const loaded = page.waitForResponse((r) => r.url().endsWith("/api/items") && r.request().method() === "GET");
  await page.goto(`${baseUrl}/items`);
  await loaded;
  const before = await items.allTextContents();

  await page.getByLabel("New item").fill(name);
  const created = page.waitForResponse((r) => r.url().endsWith("/api/items") && r.request().method() === "POST");
  await page.getByRole("button", { name: "Add item" }).click();
  const response = await created;
  checkRequestPayload(response.request().postDataJSON(), { name });
  expect(response.status()).toBe(201);
  expect((await response.json()).name).toBe(name);

  await expect(items.filter({ hasText: name })).toHaveCount(1);
  // The order is what this checks: the new item is the last one listed.
  await expect.poll(async () => (await items.allTextContents()).at(-1)).toBe(name);
  await expect(page.getByLabel("New item")).toHaveValue("");
  await expect(page.getByTestId("item-error")).toBeHidden();

  await page.reload();
  await expect(items.filter({ hasText: name })).toHaveCount(1);
  const after = await items.allTextContents();
  // Every item listed before this one was added is still listed, and comes before it.
  expect(after.slice(0, before.length)).toEqual(before);
  expect(after.indexOf(name)).toBeGreaterThanOrEqual(before.length);
  await expect(page.getByTestId("items-hint")).toHaveText("Add your first item below.");
});
