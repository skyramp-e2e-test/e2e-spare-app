// Journey: from the store's home page, apply the SAVE10 promo code at checkout and place the order.
import { test, expect, newSkyrampPlaywrightPage } from "@skyramp/skyramp";
import { CheckoutPage, baseUrl, money, seedRoundCart } from "../pages/checkout-page";

test("shopper applies SAVE10 at checkout and places the order", async ({ page, request }) => {
  test.setTimeout(45000);
  page.setDefaultTimeout(10000);
  page = newSkyrampPlaywrightPage(page);
  const checkout = new CheckoutPage(page);
  const { item, total } = await seedRoundCart(request);
  const discounted = (total / 10) * 9;

  await test.step("1. open the store and follow the Checkout link", async () => {
    await page.goto(`${baseUrl}/`);
    await page.getByRole("link", { name: "Checkout" }).click();
    await expect(page).toHaveURL(`${baseUrl}/checkout`);
    await expect(checkout.heading()).toHaveText("Checkout");
  });

  await test.step("2. the cart loads with the full total and no promo message", async () => {
    await expect.soft(checkout.cartRows().filter({ hasText: item.name })).toHaveText(`${item.name} - ${money(item.price)}`);
    await expect.soft(checkout.total()).toHaveText(money(total));
    await expect.soft(checkout.promoNote()).toHaveText("");
  });

  await test.step("3. type save10 into the promo code field", async () => {
    await checkout.promo().fill("save10");
    await expect.soft(checkout.promoNote()).toHaveText("10% off applied");
    await expect.soft(checkout.total()).toHaveText(money(discounted));
  });

  await test.step("4. replace the code with SAVE20", async () => {
    await checkout.promo().fill("SAVE20");
    await expect.soft(checkout.promoNote()).toHaveText("Unknown code");
    await expect.soft(checkout.total()).toHaveText(money(total));
  });

  await test.step("5. replace the code with SAVE10 again", async () => {
    await checkout.promo().fill("SAVE10");
    await expect.soft(checkout.promoNote()).toHaveText("10% off applied");
    await expect.soft(checkout.total()).toHaveText(money(discounted));
  });

  await test.step("6. place the order", async () => {
    await checkout.placeOrder().click();
    await expect(checkout.status()).toHaveText("Order placed");
    await expect(checkout.promoNote()).toHaveText("10% off applied");
    await expect(checkout.total()).toHaveText(money(discounted));
  });
});
