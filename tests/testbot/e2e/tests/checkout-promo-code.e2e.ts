// Checkout page promo code: SAVE10 takes 10% off the total; the rest of the page keeps working.
// Started from a Skyramp walk draft (checkout_promo.spec.ts) and fitted to the CheckoutPage page object.
import { test, expect, newSkyrampPlaywrightPage } from "@skyramp/skyramp";
import { CheckoutPage, cartItems, cartSum, money, seedRoundCart, uniqueName, baseUrl } from "../pages/checkout-page";

// Every test here reads the one shared cart, so they run one after another.
test.describe.configure({ mode: "serial" });

test.describe("checkout promo code", () => {
  let checkout: CheckoutPage;

  test.beforeEach(async ({ page }) => {
    test.setTimeout(30000);
    page.setDefaultTimeout(10000);
    page = newSkyrampPlaywrightPage(page);
    checkout = new CheckoutPage(page);
  });

  test("SAVE10 takes 10% off the total as it is typed, without a reload", async ({ page, request }) => {
    const { item, total } = await seedRoundCart(request);
    await checkout.open();
    await checkout.waitForItem(item);
    await expect(checkout.total()).toHaveText(money(total));
    const rowsBefore = await checkout.cartRows().allTextContents();
    await expect(checkout.promo()).toBeVisible();
    await expect(checkout.promoNote()).toBeAttached();

    // A marker on window survives only if the page is not reloaded or navigated.
    await page.evaluate(() => ((window as unknown as { __noReload: boolean }).__noReload = true));
    await checkout.promo().fill("SAVE10");

    await expect(checkout.promoNote()).toHaveText("10% off applied");
    await expect(checkout.total()).toHaveText(money((total / 10) * 9));
    expect(await page.evaluate(() => (window as unknown as { __noReload?: boolean }).__noReload)).toBe(true);
    await expect(checkout.cartRows()).toHaveText(rowsBefore);
  });

  test("the code is matched ignoring letter case and surrounding spaces", async ({ request }) => {
    const { item, total } = await seedRoundCart(request);
    await checkout.open();
    await checkout.waitForItem(item);

    for (const typed of ["  save10 ", "Save10"]) {
      await checkout.promo().fill(typed);
      await expect(checkout.promoNote(), `note for ${JSON.stringify(typed)}`).toHaveText("10% off applied");
      await expect(checkout.total(), `total for ${JSON.stringify(typed)}`).toHaveText(money((total / 10) * 9));
    }
  });

  test("any other code is refused as unknown and gives no discount", async ({ request }) => {
    const { item, total } = await seedRoundCart(request);
    await checkout.open();
    await checkout.waitForItem(item);

    for (const typed of ["SAVE20", "SAVE1", "SAVE100", "SAVE 10"]) {
      await checkout.promo().fill(typed);
      await expect.soft(checkout.promoNote(), `note for ${JSON.stringify(typed)}`).toHaveText("Unknown code");
      await expect.soft(checkout.total(), `total for ${JSON.stringify(typed)}`).toHaveText(money(total));
    }
  });

  test("with no code, or only spaces, the full total shows and no promo message", async ({ request }) => {
    const { item, total } = await seedRoundCart(request);
    await checkout.open();
    await checkout.waitForItem(item);
    await expect(checkout.total()).toHaveText(money(total));
    await expect(checkout.promoNote()).toHaveText("");

    await checkout.promo().fill("   ");
    await expect(checkout.promoNote()).toHaveText("");
    await expect(checkout.total()).toHaveText(money(total));
  });

  test("clearing or changing an applied SAVE10 takes the discount off again", async ({ request }) => {
    const { item, total } = await seedRoundCart(request);
    await checkout.open();
    await checkout.waitForItem(item);

    await test.step("apply SAVE10", async () => {
      await checkout.promo().fill("SAVE10");
      await expect(checkout.promoNote()).toHaveText("10% off applied");
      await expect(checkout.total()).toHaveText(money((total / 10) * 9));
    });
    await test.step("clear the field", async () => {
      await checkout.promo().fill("");
      await expect.soft(checkout.promoNote()).toHaveText("");
      await expect.soft(checkout.total()).toHaveText(money(total));
    });
    await test.step("apply SAVE10 again: 10% off once, not compounded", async () => {
      await checkout.promo().fill("SAVE10");
      await expect.soft(checkout.promoNote()).toHaveText("10% off applied");
      await expect.soft(checkout.total()).toHaveText(money((total / 10) * 9));
    });
    await test.step("delete the last character, leaving SAVE1", async () => {
      await checkout.promo().press("End");
      await checkout.promo().press("Backspace");
      await expect(checkout.promo()).toHaveValue("SAVE1");
      await expect.soft(checkout.promoNote()).toHaveText("Unknown code");
      await expect.soft(checkout.total()).toHaveText(money(total));
    });
  });

  test("every cart item is listed as name - $price and totalled without a code", async ({ request }) => {
    const name = uniqueName("Listed Item");
    const res = await request.post(`${baseUrl}/api/cart`, { data: { name, price: 250 } });
    expect(res.status()).toBe(201);
    const items = await cartItems(request);

    await checkout.open();
    await expect(checkout.cartRows().filter({ hasText: name })).toHaveText(`${name} - $2.50`);
    await expect(checkout.cartRows()).toHaveText(items.map((i) => `${i.name} - ${money(i.price)}`));
    await expect(checkout.total()).toHaveText(money(cartSum(items)));
  });
});
