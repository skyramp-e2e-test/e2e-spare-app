// Checkout page promo code (FEATURE_NEW_CHECKOUT=on): SAVE10 takes 10% off the total, other codes are unknown,
// clearing the code restores the full total. Started from a Skyramp walk recording of the SAVE10 case.
import { test, expect, newSkyrampPlaywrightPage } from "@skyramp/skyramp";
import { CheckoutPage, entryOf, money, seedCart, sumOf, tenPercentOff } from "../support/checkout-page";

test.use({ viewport: { width: 1280, height: 900 } });

let checkout: CheckoutPage;

test.beforeEach(async ({ page }) => {
  page.setDefaultTimeout(15000);
  // Wrap playwright page with Skyramp page
  page = newSkyrampPlaywrightPage(page);
  checkout = new CheckoutPage(page);
});

// Runs before the seeding below: on a fresh app the cart is empty here; otherwise it expects 10% off what is there.
test("SAVE10 on an empty cart gives a $0.00 total", async () => {
  await checkout.open();
  const items = await checkout.fillCode("SAVE10");
  await expect(checkout.note).toHaveText("10% off applied");
  await expect(checkout.total).toHaveText(money(tenPercentOff(sumOf(items))));
  if (items.length === 0) await expect(checkout.total).toHaveText("$0.00");
});

test.describe("with Widget and Gadget in the cart", () => {
  test.beforeAll(async ({ request }) => {
    await seedCart(request);
  });

  test("checkout page shows an empty labelled Promo code field between the cart and the total", async () => {
    await checkout.open();
    await expect(checkout.promo).toBeVisible();
    await expect(checkout.promo).toHaveAttribute("id", "promo");
    await expect(checkout.promo).toHaveValue("");
    await expect(checkout.note).toBeAttached();
    await expect(checkout.note).toHaveText("");
    const order = await checkout.page.evaluate(() =>
      Array.from(document.querySelectorAll("#cart, #promo, #total")).map((e) => e.id),
    );
    expect(order).toEqual(["cart", "promo", "total"]);
  });

  test("without a code the page lists the cart and shows the full total", async () => {
    const items = await checkout.open();
    expect(items.map((i) => i.name)).toEqual(expect.arrayContaining(["Widget", "Gadget"]));
    await expect(checkout.cartEntries).toHaveText(items.map(entryOf));
    await expect(checkout.cartList).toContainText("Widget - $10.00");
    await expect(checkout.cartList).toContainText("Gadget - $9.99");
    await expect(checkout.total).toHaveText(money(sumOf(items)));
    await expect(checkout.note).toHaveText("");
  });

  test("typing SAVE10 takes 10% off the total and says it was applied, without a reload", async () => {
    const loaded = await checkout.open();
    await expect(checkout.total).toHaveText(money(sumOf(loaded)));
    // A reload would drop this marker.
    await checkout.page.evaluate(() => ((window as unknown as { __noReload: boolean }).__noReload = true));
    const items = await checkout.typeCode("SAVE10");
    await expect(checkout.note).toHaveText("10% off applied");
    await expect(checkout.total).toHaveText(money(tenPercentOff(sumOf(items))));
    await expect(checkout.promo).toHaveValue("SAVE10");
    expect(await checkout.page.evaluate(() => (window as unknown as { __noReload?: boolean }).__noReload)).toBe(true);
  });

  test("the code is matched ignoring case and surrounding spaces", async () => {
    await checkout.open();
    for (const code of ["save10", "  Save10  "]) {
      await test.step(`code ${JSON.stringify(code)}`, async () => {
        const items = await checkout.fillCode(code);
        await expect.soft(checkout.note).toHaveText("10% off applied");
        await expect.soft(checkout.total).toHaveText(money(tenPercentOff(sumOf(items))));
      });
    }
  });

  test("any other non-empty code is unknown and leaves the full total", async () => {
    await checkout.open();
    for (const code of ["SAVE1", "SAVE100", "SAVE 10", "FOO"]) {
      await test.step(`code ${JSON.stringify(code)}`, async () => {
        const items = await checkout.fillCode(code);
        await expect.soft(checkout.note).toHaveText("Unknown code");
        await expect.soft(checkout.total).toHaveText(money(sumOf(items)));
      });
    }
  });

  test("changing an applied SAVE10 to an unknown code removes the discount", async () => {
    await checkout.open();
    const applied = await checkout.fillCode("SAVE10");
    await expect(checkout.note).toHaveText("10% off applied");
    await expect(checkout.total).toHaveText(money(tenPercentOff(sumOf(applied))));
    const items = await checkout.fillCode("SAVE10X");
    await expect(checkout.note).toHaveText("Unknown code");
    await expect(checkout.total).toHaveText(money(sumOf(items)));
  });

  test("a whitespace-only code applies nothing and shows no note", async () => {
    await checkout.open();
    const items = await checkout.fillCode("   ");
    await expect(checkout.note).toHaveText("");
    await expect(checkout.total).toHaveText(money(sumOf(items)));
  });

  test("clearing an applied SAVE10 restores the full total", async () => {
    await checkout.open();
    const applied = await checkout.fillCode("SAVE10");
    await expect(checkout.note).toHaveText("10% off applied");
    await expect(checkout.total).toHaveText(money(tenPercentOff(sumOf(applied))));
    const items = await checkout.fillCode("");
    await expect(checkout.note).toHaveText("");
    await expect(checkout.total).toHaveText(money(sumOf(items)));
  });

  test("re-entering SAVE10 does not compound the discount", async () => {
    await checkout.open();
    let items = await checkout.fillCode("SAVE10");
    await expect(checkout.total).toHaveText(money(tenPercentOff(sumOf(items))));
    for (let i = 0; i < 3; i++) {
      await checkout.fillCode("SAVE10 ");
      items = await checkout.fillCode("SAVE10");
    }
    await expect(checkout.note).toHaveText("10% off applied");
    await expect(checkout.total).toHaveText(money(tenPercentOff(sumOf(items))));
  });
});
