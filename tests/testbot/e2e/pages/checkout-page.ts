// Page object for the store's /checkout page, and the cart setup its tests share.
import { expect, type APIRequestContext, type Page } from "@playwright/test";

export const baseUrl = process.env.SKYRAMP_TEST_SERVICE_URL_STORE || process.env.SKYRAMP_TEST_BASE_URL || "http://localhost:3000";

type Item = { name: string; price: number };

/** Cents as the page shows them: $X.YY. */
export const money = (cents: number): string => "$" + (cents / 100).toFixed(2);

export async function cartItems(request: APIRequestContext): Promise<Item[]> {
  const res = await request.get(`${baseUrl}/api/cart`);
  expect(res.status()).toBe(200);
  return (await res.json()).items as Item[];
}

export const cartSum = (items: Item[]): number => items.reduce((s, i) => s + i.price, 0);

export const uniqueName = (prefix: string): string => `${prefix} ${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

/**
 * The cart is one in-memory list every test shares and nothing can clear: add an item whose price makes the
 * cart's sum a multiple of 10 cents, so 10% off is a whole number of cents. Returns the item and the new sum.
 */
export async function seedRoundCart(request: APIRequestContext, prefix = "Promo Widget"): Promise<{ item: Item; total: number }> {
  const before = cartSum(await cartItems(request));
  const item = { name: uniqueName(prefix), price: 1000 + ((10 - (before % 10)) % 10) };
  const res = await request.post(`${baseUrl}/api/cart`, { data: item });
  expect(res.status()).toBe(201);
  return { item, total: before + item.price };
}

export class CheckoutPage {
  constructor(readonly page: Page) {}

  readonly heading = () => this.page.getByRole("heading", { name: "Checkout" });
  readonly cart = () => this.page.locator("#cart");
  readonly cartRows = () => this.cart().getByRole("listitem");
  readonly promo = () => this.page.getByLabel("Promo code");
  readonly promoNote = () => this.page.locator("#promo-note");
  readonly total = () => this.page.locator("#total");
  readonly placeOrder = () => this.page.getByRole("button", { name: "Place order" });
  readonly status = () => this.page.getByRole("status");

  async open(): Promise<void> {
    await this.page.goto(`${baseUrl}/checkout`);
    await expect(this.heading()).toBeVisible();
  }

  /** Waits until the cart has loaded: the row of the item this test added is listed. */
  async waitForItem(item: Item): Promise<void> {
    await expect(this.cartRows().filter({ hasText: item.name })).toHaveText(`${item.name} - ${money(item.price)}`);
  }
}
