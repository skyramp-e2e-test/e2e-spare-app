import { test, expect } from "@playwright/test";
import { newSkyrampPlaywrightPage } from "@skyramp/skyramp";
import { ShopPage } from "../pages/shop-page";

test("shop page heading reads exactly 'Shop · stock levels'", async ({ page }) => {
  page = newSkyrampPlaywrightPage(page);
  const shop = new ShopPage(page);
  await page.goto("/");

  await expect(shop.heading).toHaveCount(1);
  await expect(shop.heading).toHaveText("Shop · stock levels", { useInnerText: true });
  await expect(page.getByRole("heading", { level: 1, name: "Shop · stock levels", exact: true })).toHaveCount(1);
  // The old heading "Shop" is gone.
  await expect(shop.headingNamedShop).toHaveCount(0);
});
