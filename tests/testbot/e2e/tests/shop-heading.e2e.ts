// The shop page's main heading names stock levels: "Shop · stock levels" (middle dot U+00B7), no longer just "Shop".
import { test, expect, getBaseUrl, newSkyrampPlaywrightPage } from "@skyramp/skyramp";

const baseUrl = getBaseUrl("SKYRAMP_TEST_BASE_URL", "http://localhost:8080");

test("shop page level-1 heading reads exactly 'Shop · stock levels'", async ({ page }) => {
    page.setDefaultTimeout(15000);
    page = newSkyrampPlaywrightPage(page);

    await page.goto(`${baseUrl}/`);

    const h1 = page.getByRole("heading", { level: 1 });
    await expect(h1).toHaveCount(1);
    // Exact match: the old "Shop" and a mis-decoded "Shop Â· stock levels" both fail.
    await expect(h1).toHaveText("Shop · stock levels");
    // The separator is the middle dot itself, not mojibake.
    expect(await h1.textContent()).toBe("Shop · stock levels");
    await expect(page.getByRole("heading", { name: "Shop", exact: true })).toHaveCount(0);
    await expect(page.getByText("Â·")).toHaveCount(0);
});
