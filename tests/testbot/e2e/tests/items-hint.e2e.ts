// The Items page shows the hint "Add an item to start your list." under its heading.
import { test, expect, newSkyrampPlaywrightPage } from "@skyramp/skyramp";
import { signIn } from "../support/sign-in";

const HINT = "Add an item to start your list.";
const pageTimeout = 15000;

test.use({ viewport: { width: 1280, height: 900 } });

test.describe("Items page hint", () => {
  test("shows exactly one hint reading the exact text after sign-in", async ({ page }) => {
    page.setDefaultTimeout(pageTimeout);
    page = newSkyrampPlaywrightPage(page);

    await signIn(page);
    await expect(page.getByRole("heading", { name: "Items" })).toBeVisible();

    const hint = page.getByTestId("items-hint");
    await expect(hint).toHaveCount(1);
    await expect(hint).toBeVisible();
    await expect(hint).toHaveText(HINT, { useInnerText: true });
    await expect(page.getByText(HINT, { exact: true })).toHaveCount(1);
  });

  test("hint sits under the Items heading, before the sign-in status and the add-item form", async ({ page }) => {
    page.setDefaultTimeout(pageTimeout);
    page = newSkyrampPlaywrightPage(page);

    const email = await signIn(page);
    const heading = page.getByRole("heading", { name: "Items", level: 1 });
    const hint = page.getByTestId("items-hint");
    const status = page.getByTestId("user-status");
    const form = page.getByTestId("add-item-form");
    await expect(hint).toHaveText(HINT);
    await expect(status).toHaveText(`Signed in as ${email}`);

    // Document order: heading, hint, status, form.
    const handles = await Promise.all(
      [heading, hint, status, form].map((el) => el.elementHandle()),
    );
    const order = await page.evaluate(
      (els) =>
        els.slice(1).map((el, i) =>
          Boolean(els[i] && el && els[i]!.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING)),
      handles,
    );
    // heading → hint, hint → status, status → form
    expect(order).toEqual([true, true, true]);

    // On screen, too: each one starts below the one before it.
    const ys: number[] = [];
    for (const el of [heading, hint, status, form]) {
      const box = await el.boundingBox();
      expect(box).not.toBeNull();
      ys.push(box!.y);
    }
    expect(ys[1]).toBeGreaterThan(ys[0]);
    expect(ys[2]).toBeGreaterThan(ys[1]);
    expect(ys[3]).toBeGreaterThan(ys[2]);
  });
});
