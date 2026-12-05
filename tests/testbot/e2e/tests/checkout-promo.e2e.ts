// Started from a Skyramp UI recording (skyramp generate ui rest, v1.3.52) of /checkout with the promo code.
// Checkout page promo code: SAVE10 takes 10% off, other codes are unknown, and the cart list and Place order still work.
import { test, expect, newSkyrampPlaywrightPage } from '@skyramp/skyramp';
import { type CartItem, CheckoutPage, getCart, money, seedCart } from '../support/checkout-page';

const pageTimeout = 15000;

test.use({
    viewport: { width: 1280, height: 900 },
});

let checkout: CheckoutPage;
let cartBeforeOpen: CartItem[];

test.beforeEach(async ({ page, request }) => {
    test.setTimeout(60000);
    page.setDefaultTimeout(pageTimeout);
    // Wrap playwright page with Skyramp page
    page = newSkyrampPlaywrightPage(page);
    await seedCart(request);
    cartBeforeOpen = await getCart(request);
    checkout = new CheckoutPage(page, request);
    await checkout.open();
});

test('typing SAVE10 takes 10% off the total and shows the note, without a reload or button press', async ({ page }) => {
    let navigations = 0;
    page.on('framenavigated', (frame) => { if (frame === page.mainFrame()) navigations++; });
    await checkout.typePromo('SAVE10');
    await expect(checkout.promoNote).toHaveText('10% off applied');
    await checkout.expectDiscountedTotal();
    expect(navigations, 'the page did not reload').toBe(0);
    await expect(checkout.status).toHaveText('');
});

test('the promo code is matched ignoring letter case and surrounding spaces', async () => {
    await test.step('padded lower case "  save10  "', async () => {
        await checkout.typePromo('  save10  ');
        await expect(checkout.promoNote).toHaveText('10% off applied');
        await checkout.expectDiscountedTotal();
    });
    await test.step('mixed case "Save10"', async () => {
        await checkout.clearPromo();
        await checkout.typePromo('Save10');
        await expect(checkout.promoNote).toHaveText('10% off applied');
        await checkout.expectDiscountedTotal();
    });
});

test('a code other than SAVE10 is reported as unknown and leaves the full total', async () => {
    for (const code of ['SAVE20', 'SAVE1', 'SAVE100']) {
        await test.step(`code ${code}`, async () => {
            await checkout.clearPromo();
            await checkout.typePromo(code);
            await expect(checkout.promo).toHaveValue(code);
            await expect(checkout.promoNote).toHaveText('Unknown code');
            await checkout.expectFullTotal();
        });
    }
});

test('removing an applied code removes the discount and the note', async () => {
    await test.step('SAVE10 applies the discount', async () => {
        await checkout.typePromo('SAVE10');
        await expect(checkout.promoNote).toHaveText('10% off applied');
        await checkout.expectDiscountedTotal();
    });
    await test.step('one Backspace (SAVE1) shows Unknown code and the full total', async () => {
        await checkout.promo.press('Backspace');
        await expect(checkout.promo).toHaveValue('SAVE1');
        await expect(checkout.promoNote).toHaveText('Unknown code');
        await checkout.expectFullTotal();
    });
    await test.step('clearing the field empties the note and restores the full total', async () => {
        await checkout.clearPromo();
        await expect(checkout.promoNote).toHaveText('');
        await checkout.expectFullTotal();
    });
    await test.step('typing SAVE10 again discounts once (sum * 0.9, not 0.81)', async () => {
        await checkout.typePromo('SAVE10');
        await expect(checkout.promoNote).toHaveText('10% off applied');
        await checkout.expectDiscountedTotal();
    });
});

test('with no code entered there is no promo note and the full total', async () => {
    await expect(checkout.promo).toBeVisible();
    await expect(checkout.promo).toHaveValue('');
    await expect(checkout.promoNote).toHaveText('');
    await checkout.expectFullTotal();
});

test('the cart list shows each item from GET /api/cart as "name - $x.xx"', async ({ request }) => {
    // The cart only grows (other tests may add to it after the page loaded): the page lists GET /api/cart as it was
    // when it rendered, so its list is the start of the current cart and holds at least what was there before opening.
    const fromApi = (await getCart(request)).map((i) => `${i.name} - ${money(i.price)}`);
    const listed = await checkout.cartItems.allTextContents();
    expect(listed.length).toBeGreaterThanOrEqual(cartBeforeOpen.length);
    expect(listed).toEqual(fromApi.slice(0, listed.length));
    expect(listed).toContain('Widget - $10.00');
    expect(listed).toContain('Gadget - $20.00');
});

test('Place order reports the order as placed, also with SAVE10 entered', async () => {
    await checkout.typePromo('SAVE10');
    await expect(checkout.promoNote).toHaveText('10% off applied');
    await expect(checkout.status).toHaveText('');
    await checkout.placeOrder.click();
    await expect(checkout.status).toHaveText('Order placed');
});
