// Journey: from the store's home page, apply the SAVE10 promo code at checkout and place the order.
import { test, expect, newSkyrampPlaywrightPage } from "@skyramp/skyramp";
import { baseUrl, type CartItem, CheckoutPage, entryOf, money, seedCart, sumOf, tenPercentOff } from "../support/checkout-page";

test.use({ viewport: { width: 1280, height: 900 } });

test.beforeAll(async ({ request }) => {
  await seedCart(request);
});

test("shopper applies SAVE10 at checkout and places the order", async ({ page }) => {
  page.setDefaultTimeout(15000);
  // Wrap playwright page with Skyramp page
  page = newSkyrampPlaywrightPage(page);
  const checkout = new CheckoutPage(page);
  let items: CartItem[] = [];

  await test.step("1. home page: follow the Checkout link", async () => {
    await page.goto(`${baseUrl}/`);
    items = await checkout.itemsLoadedBy(() => page.getByRole("link", { name: "Checkout" }).click());
    await expect(page).toHaveURL(`${baseUrl}/checkout`);
    await expect.soft(checkout.heading).toBeVisible();
  });

  await test.step("2. checkout: cart listed with full total, empty Promo code and no note", async () => {
    await expect.soft(checkout.cartEntries).toHaveText(items.map(entryOf));
    await expect.soft(checkout.cartList).toContainText("Widget - $10.00");
    await expect.soft(checkout.cartList).toContainText("Gadget - $9.99");
    await expect.soft(checkout.total).toHaveText(money(sumOf(items)));
    await expect.soft(checkout.promo).toHaveValue("");
    await expect.soft(checkout.note).toHaveText("");
  });

  await test.step("3. type an unknown code", async () => {
    items = await checkout.typeCode("Foo");
    await expect.soft(checkout.note).toHaveText("Unknown code");
    await expect.soft(checkout.total).toHaveText(money(sumOf(items)));
  });

  await test.step("4. clear and type save10", async () => {
    items = await checkout.typeCode("save10");
    await expect.soft(checkout.note).toHaveText("10% off applied");
    await expect.soft(checkout.total).toHaveText(money(tenPercentOff(sumOf(items))));
  });

  await test.step("5. clear the Promo code field", async () => {
    items = await checkout.fillCode("");
    await expect.soft(checkout.note).toHaveText("");
    await expect.soft(checkout.total).toHaveText(money(sumOf(items)));
  });

  await test.step("6. type SAVE10 again: still a single 10% off", async () => {
    items = await checkout.typeCode("SAVE10");
    await expect.soft(checkout.note).toHaveText("10% off applied");
    await expect.soft(checkout.total).toHaveText(money(tenPercentOff(sumOf(items))));
  });

  await test.step("7. place the order", async () => {
    await checkout.placeOrder.click();
    await expect.soft(checkout.status).toHaveText("Order placed");
    await expect.soft(checkout.note).toHaveText("10% off applied");
    await expect.soft(checkout.total).toHaveText(money(tenPercentOff(sumOf(items))));
  });
});
