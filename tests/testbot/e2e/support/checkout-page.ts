// Page object and cart helpers for the store's checkout page (served with FEATURE_NEW_CHECKOUT=on).
import type { APIRequestContext, Locator, Page } from "@playwright/test";
import { getBaseUrl } from "@skyramp/skyramp";

export const baseUrl: string = getBaseUrl("SKYRAMP_TEST_BASE_URL", "http://localhost:3000");

export type CartItem = { name: string; price: number };

/** Cents formatted the way the page shows them: 1999 -> "$19.99". */
export const money = (cents: number): string => "$" + (cents / 100).toFixed(2);
export const sumOf = (items: CartItem[]): number => items.reduce((s, i) => s + i.price, 0);
/** SAVE10 total: 10% off the cart sum, rounded to the cent. */
export const tenPercentOff = (cents: number): number => Math.round(cents * 0.9);
/** The cart list entry the page renders for an item: "Widget - $10.00". */
export const entryOf = (item: CartItem): string => `${item.name} - ${money(item.price)}`;

/** The plan's seed items. The cart is a shared in-memory list with no delete route, so these stay in the app. */
export const SEED_ITEMS: CartItem[] = [
  { name: "Widget", price: 1000 },
  { name: "Gadget", price: 999 },
];

export async function seedCart(request: APIRequestContext): Promise<void> {
  for (const item of SEED_ITEMS) {
    const res = await request.post(`${baseUrl}/api/cart`, { data: item });
    if (res.status() !== 201) throw new Error(`seeding ${item.name} failed: ${res.status()} ${await res.text()}`);
  }
}

export class CheckoutPage {
  readonly heading: Locator;
  readonly cartList: Locator;
  readonly cartEntries: Locator;
  readonly promo: Locator;
  readonly note: Locator;
  readonly total: Locator;
  readonly placeOrder: Locator;
  readonly status: Locator;

  constructor(readonly page: Page) {
    this.heading = page.getByRole("heading", { name: "Checkout" });
    this.cartList = page.locator("#cart");
    this.cartEntries = this.cartList.getByRole("listitem");
    this.promo = page.getByLabel("Promo code");
    this.note = page.locator("#promo-note");
    this.total = page.locator("#total");
    this.placeOrder = page.getByRole("button", { name: "Place order" });
    this.status = page.getByRole("status");
  }

  /** Waits for the page's next GET /api/cart while `action` runs, and returns the items it rendered from. */
  async itemsLoadedBy(action: () => Promise<unknown>): Promise<CartItem[]> {
    const [response] = await Promise.all([
      this.page.waitForResponse((r) => new URL(r.url()).pathname === "/api/cart" && r.request().method() === "GET"),
      action(),
    ]);
    return ((await response.json()) as { items: CartItem[] }).items;
  }

  /** Opens /checkout and returns the cart items the page loaded. */
  async open(): Promise<CartItem[]> {
    return this.itemsLoadedBy(() => this.page.goto(`${baseUrl}/checkout`));
  }

  /** Sets the field's value (one input event) and returns the cart items the re-run total used. */
  async fillCode(code: string): Promise<CartItem[]> {
    return this.itemsLoadedBy(() => this.promo.fill(code));
  }

  /** Clears the field and types `code` key by key; returns the items the total after the last key used. */
  async typeCode(code: string): Promise<CartItem[]> {
    // Filling an already-empty field fires no input event, so there is no reload of the cart to wait for.
    if (await this.promo.inputValue()) await this.fillCode("");
    await this.promo.pressSequentially(code.slice(0, -1));
    return this.itemsLoadedBy(() => this.promo.press(code.slice(-1)));
  }
}
