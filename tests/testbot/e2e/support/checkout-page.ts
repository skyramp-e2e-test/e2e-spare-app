// Page object and cart helpers for the store's /checkout page, shared by the checkout browser tests.
import { expect, type APIRequestContext, type Locator, type Page } from '@playwright/test';

export const storeUrl = process.env.SKYRAMP_TEST_BASE_URL || 'http://localhost:3000';
export const pagesUrl = process.env.SKYRAMP_TEST_SERVICE_URL_UI || storeUrl;

export type CartItem = { name: string; price: number };

/** Formats cents the way the checkout page shows money: $x.xx */
export const money = (cents: number): string => '$' + (cents / 100).toFixed(2);

export async function getCart(request: APIRequestContext): Promise<CartItem[]> {
    const res = await request.get(`${storeUrl}/api/cart`);
    expect(res.status()).toBe(200);
    return (await res.json()).items as CartItem[];
}

export const cartSum = (items: CartItem[]): number => items.reduce((s, i) => s + i.price, 0);

/**
 * Seeds Widget ($10.00) and Gadget ($20.00) through the API. The in-memory cart only grows, so where items already in
 * it leave the sum off a multiple of 10 cents, a small pad item is added: 10% off is then a whole number of cents and
 * the tests do not depend on a rounding rule.
 */
export async function seedCart(request: APIRequestContext): Promise<void> {
    for (const item of [{ name: 'Widget', price: 1000 }, { name: 'Gadget', price: 2000 }]) {
        const res = await request.post(`${storeUrl}/api/cart`, { data: item });
        expect(res.status()).toBe(201);
        expect(await res.json()).toEqual(item);
    }
    const pad = (10 - (cartSum(await getCart(request)) % 10)) % 10;
    if (pad > 0) {
        const res = await request.post(`${storeUrl}/api/cart`, { data: { name: 'Rounding pad', price: pad } });
        expect(res.status()).toBe(201);
    }
}

export class CheckoutPage {
    readonly heading: Locator;
    readonly cartItems: Locator;
    readonly promo: Locator;
    readonly promoNote: Locator;
    readonly total: Locator;
    readonly placeOrder: Locator;
    readonly status: Locator;

    constructor(readonly page: Page, readonly request: APIRequestContext) {
        this.heading = page.getByRole('heading', { name: 'Checkout' });
        this.cartItems = page.locator('#cart').getByRole('listitem');
        this.promo = page.getByLabel('Promo code');
        this.promoNote = page.locator('#promo-note');
        this.total = page.locator('#total');
        this.placeOrder = page.getByRole('button', { name: 'Place order' });
        this.status = page.getByRole('status');
    }

    async open(): Promise<void> {
        await this.page.goto(`${pagesUrl}/checkout`);
        await this.expectFullTotal();
    }

    /** Prices in cents of the items the page lists, read from their "name - $x.xx" text. */
    async listedPrices(): Promise<number[]> {
        return (await this.cartItems.allTextContents()).map((text) => {
            const m = /\$(\d+)\.(\d{2})$/.exec(text);
            return m ? Number(m[1]) * 100 + Number(m[2]) : NaN;
        });
    }

    /**
     * #total shows the sum of the items the page lists (fetched from GET /api/cart in the same render), less 10% when
     * `discounted`; retried until it holds. Other tests may add to the shared cart, so the page's own list is the base.
     * soft: the test goes on after a failure.
     */
    async expectTotal(discounted: boolean, soft = false): Promise<void> {
        await (soft ? expect.soft : expect).poll(async () => {
            const prices = await this.listedPrices();
            const sum = prices.reduce((s, p) => s + p, 0);
            const expected = prices.length ? money(discounted ? (sum * 9) / 10 : sum) : 'a listed cart';
            const shown = await this.total.textContent();
            return shown === expected ? 'match' : `#total ${shown}, expected ${expected}`;
        }, { message: discounted ? '#total shows the cart sum less 10%' : '#total shows the full cart sum' }).toBe('match');
    }

    expectFullTotal(soft = false): Promise<void> {
        return this.expectTotal(false, soft);
    }

    expectDiscountedTotal(soft = false): Promise<void> {
        return this.expectTotal(true, soft);
    }

    /** Types into the Promo code field with real key presses. */
    async typePromo(text: string): Promise<void> {
        await this.promo.pressSequentially(text);
    }

    /** Selects all of the Promo code field and deletes it with the keyboard. */
    async clearPromo(): Promise<void> {
        await this.promo.press('ControlOrMeta+a');
        await this.promo.press('Backspace');
        await expect(this.promo).toHaveValue('');
    }
}
