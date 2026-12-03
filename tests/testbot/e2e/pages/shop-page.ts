import type { Locator, Page } from "@playwright/test";

/** The shop page at / (web/public/index.html). */
export class ShopPage {
  readonly heading: Locator;
  readonly headingNamedShop: Locator;
  readonly nameInput: Locator;
  readonly addButton: Locator;
  readonly listItems: Locator;
  readonly alert: Locator;

  constructor(readonly page: Page) {
    this.heading = page.getByRole("heading", { level: 1 });
    this.headingNamedShop = page.getByRole("heading", { name: "Shop", exact: true });
    this.nameInput = page.getByLabel("Name");
    this.addButton = page.getByRole("button", { name: "Add" });
    this.listItems = page.locator("#list").getByRole("listitem");
    this.alert = page.getByRole("alert");
  }

  /** Waits for the page's own load of the item list (GET /api/items). */
  itemsLoaded() {
    return this.page.waitForResponse((r) => r.url().endsWith("/api/items") && r.request().method() === "GET");
  }

  /** The item names the list shows, in their order. */
  itemNames() {
    return this.listItems.allTextContents();
  }
}
