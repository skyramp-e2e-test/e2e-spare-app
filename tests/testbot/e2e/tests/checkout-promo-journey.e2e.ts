// Journey: from the store home page, open Checkout, try codes, apply SAVE10 and place the order.
import { test, expect, newSkyrampPlaywrightPage } from '@skyramp/skyramp';
import { CheckoutPage, getCart, money, pagesUrl, seedCart } from '../support/checkout-page';

test.use({
    viewport: { width: 1280, height: 900 },
});

test('shopper applies the SAVE10 promo code at checkout and places the order', async ({ page, request }) => {
    test.setTimeout(90000);
    page.setDefaultTimeout(15000);
    // Wrap playwright page with Skyramp page
    page = newSkyrampPlaywrightPage(page);
    await seedCart(request);
    const cartBeforeOpen = await getCart(request);
    const checkout = new CheckoutPage(page, request);

    await test.step('1. home page: click the Checkout link', async () => {
        await page.goto(`${pagesUrl}/`);
        await page.getByRole('link', { name: 'Checkout' }).click();
        await expect(page).toHaveURL(/\/checkout$/);
        await expect.soft(checkout.heading).toBeVisible();
        await expect.soft(checkout.promo).toBeVisible();
    });

    await test.step('2. checkout: items and full total with no code entered', async () => {
        await expect.soft(checkout.promo).toHaveValue('');
        await expect.soft(checkout.promoNote).toHaveText('');
        await checkout.expectFullTotal(true);
        const fromApi = (await getCart(request)).map((i) => `${i.name} - ${money(i.price)}`);
        const shown = await checkout.cartItems.allTextContents();
        expect.soft(shown.length).toBeGreaterThanOrEqual(cartBeforeOpen.length);
        expect.soft(shown).toEqual(fromApi.slice(0, shown.length));
        expect.soft(shown).toContain('Widget - $10.00');
        expect.soft(shown).toContain('Gadget - $20.00');
    });

    await test.step('3. checkout: SAVE20 is an unknown code and leaves the total', async () => {
        await checkout.typePromo('SAVE20');
        await expect.soft(checkout.promoNote).toHaveText('Unknown code');
        await checkout.expectFullTotal(true);
    });

    await test.step('4. checkout: " save10 " applies 10% off', async () => {
        await checkout.clearPromo();
        await checkout.typePromo(' save10 ');
        await expect.soft(checkout.promoNote).toHaveText('10% off applied');
        await checkout.expectDiscountedTotal(true);
    });

    await test.step('5. checkout: clearing the field removes the discount and the note', async () => {
        await checkout.clearPromo();
        await expect.soft(checkout.promoNote).toHaveText('');
        await checkout.expectFullTotal(true);
    });

    await test.step('6. checkout: SAVE10 and Place order', async () => {
        await checkout.typePromo('SAVE10');
        await expect.soft(checkout.promoNote).toHaveText('10% off applied');
        await checkout.expectDiscountedTotal(true);
        await checkout.placeOrder.click();
        await expect(checkout.status).toHaveText('Order placed');
        await expect(checkout.promoNote).toHaveText('10% off applied');
        await checkout.expectDiscountedTotal(true);
    });
});
