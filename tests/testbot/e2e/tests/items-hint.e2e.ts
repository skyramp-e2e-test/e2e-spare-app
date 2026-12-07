// Items page hint: the Items page shows "Add an item to start your list." under its heading,
// signed in or not, and the page still works around it (sign in, add an item, reload).
// Drafted with the Skyramp walk helper, then extended to check every part of each case.
import { test, checkRequestPayload, expect, getBaseUrl, newSkyrampPlaywrightPage } from '@skyramp/skyramp';
import type { Locator, Page } from '@playwright/test';

const HINT = 'Add an item to start your list.';
const NOT_SIGNED_IN = 'You are not signed in.';
const pageTimeout = 15000;

const baseUrl = getBaseUrl('SKYRAMP_TEST_BASE_URL', 'http://localhost:3000');

function credentials(): { username: string; password: string } {
  const username = process.env.SKYRAMP_UI_USERNAME;
  const password = process.env.SKYRAMP_UI_PASSWORD;
  if (!username || !password) {
    throw new Error('SKYRAMP_UI_USERNAME and SKYRAMP_UI_PASSWORD must be set to sign in');
  }
  return { username, password };
}

test.use({
  viewport: { width: 1280, height: 900 },
});

// The Items page's elements, found by role, label and test id.
class ItemsPage {
  readonly heading: Locator;
  readonly hint: Locator;
  readonly userStatus: Locator;
  readonly form: Locator;
  readonly nameInput: Locator;
  readonly addButton: Locator;
  readonly error: Locator;
  readonly items: Locator;

  constructor(readonly page: Page) {
    this.heading = page.getByRole('heading', { name: 'Items', level: 1 });
    this.hint = page.getByTestId('items-hint');
    this.userStatus = page.getByTestId('user-status');
    this.form = page.getByTestId('add-item-form');
    this.nameInput = page.getByLabel('New item');
    this.addButton = page.getByRole('button', { name: 'Add item' });
    this.error = page.getByTestId('item-error');
    this.items = page.getByTestId('items-list').getByTestId('item');
  }

  // The list entry holding exactly `name`.
  itemNamed(name: string): Locator {
    return this.items.filter({ has: this.page.getByText(name, { exact: true }) });
  }

  // True when the entry holding `name` is the last entry of the list.
  async isLastItem(name: string): Promise<boolean> {
    return this.itemNamed(name).evaluate((el) => el.nextElementSibling === null);
  }

  // True when `first` comes before `second` in the page.
  async isBefore(first: Locator, second: Locator): Promise<boolean> {
    const other = await second.elementHandle();
    return first.evaluate(
      (a, b) => !!b && (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0,
      other,
    );
  }

  // The hint reads exactly HINT and sits after the Items heading and before the add-item form.
  async expectHintUnderHeading(soft = false): Promise<void> {
    const ex = soft ? expect.soft : expect;
    await ex(this.heading).toBeVisible();
    await ex(this.hint).toBeVisible();
    await ex(this.hint).toHaveText(HINT);
    await ex(this.form).toBeVisible();
    ex(await this.isBefore(this.heading, this.hint), 'hint comes after the Items heading').toBe(true);
    ex(await this.isBefore(this.hint, this.form), 'hint comes before the New item form').toBe(true);
  }
}

async function signIn(page: Page, username: string, password: string): Promise<void> {
  await page.getByLabel('Email').fill(username);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL(`${baseUrl}/items`);
}

test.describe('Items page hint', () => {
  test.beforeEach(async ({ page }) => {
    page.setDefaultTimeout(pageTimeout);
  });

  test('signed-in user sees the hint under the Items heading, above the add-item form', async ({ page }) => {
    page = newSkyrampPlaywrightPage(page);
    const { username, password } = credentials();
    await page.goto(`${baseUrl}/login`);
    await signIn(page, username, password);

    const items = new ItemsPage(page);
    await expect(page).toHaveURL(`${baseUrl}/items`);
    await expect(items.userStatus).toHaveText(`Signed in as ${username}`);
    await items.expectHintUnderHeading();
  });

  test('signed-out visitor sees the hint alongside the not-signed-in status', async ({ browser }) => {
    // A fresh context: no session cookie.
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    try {
      const page = newSkyrampPlaywrightPage(await context.newPage());
      page.setDefaultTimeout(pageTimeout);
      expect(await context.cookies()).toHaveLength(0);
      await page.goto(`${baseUrl}/items`);

      const items = new ItemsPage(page);
      await expect(items.userStatus).toHaveText(NOT_SIGNED_IN);
      await expect(items.hint).toBeVisible();
      await expect(items.hint).toHaveText(HINT);
    } finally {
      await context.close();
    }
  });

  test('journey: sign in, see the hint, add an item and reload', async ({ page }) => {
    test.setTimeout(60000);
    page = newSkyrampPlaywrightPage(page);
    const { username, password } = credentials();
    const items = new ItemsPage(page);
    const name = `hint-journey-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    await test.step('1. sign in from /login', async () => {
      await page.goto(`${baseUrl}/login`);
      await signIn(page, username, password);
      await expect(page).toHaveURL(`${baseUrl}/items`);
      await expect(items.heading).toBeVisible();
    });

    await test.step('2. the Items page shows the heading, hint, signed-in status and form', async () => {
      await items.expectHintUnderHeading(true);
      await expect.soft(items.userStatus).toHaveText(`Signed in as ${username}`);
      expect.soft(await items.isBefore(items.hint, items.userStatus), 'hint comes before the user status').toBe(true);
      expect.soft(await items.isBefore(items.userStatus, items.form), 'user status comes before the form').toBe(true);
    });

    await test.step('3. add an item', async () => {
      await items.nameInput.fill(name);
      const responsePromise = page.waitForResponse(
        (r) => r.url() === `${baseUrl}/api/items` && r.request().method() === 'POST',
      );
      await items.addButton.click();
      const response = await responsePromise;
      checkRequestPayload(response.request().postDataJSON(), { name });
      expect.soft(response.status()).toBe(201);
      await expect.soft(items.itemNamed(name)).toHaveText(name);
      await expect.soft.poll(() => items.isLastItem(name), { message: 'added item is the last entry' }).toBe(true);
      await expect.soft(items.nameInput).toHaveValue('');
      await expect.soft(items.error).toBeHidden();
    });

    await test.step('4. reload: the item, hint and signed-in status are still there', async () => {
      await page.reload();
      await expect(page).toHaveURL(`${baseUrl}/items`);
      await expect(items.userStatus).toHaveText(`Signed in as ${username}`);
      await expect(items.itemNamed(name)).toHaveText(name);
      await expect.poll(() => items.isLastItem(name), { message: 'added item is still the last entry' }).toBe(true);
      await expect(items.heading).toBeVisible();
      await expect(items.hint).toHaveText(HINT);
      await expect(items.nameInput).toHaveValue('');
      await expect(items.error).toBeHidden();
    });
  });

  test('journey: open Items before signing in, then sign in from it', async ({ browser }) => {
    test.setTimeout(60000);
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    try {
      const page = newSkyrampPlaywrightPage(await context.newPage());
      page.setDefaultTimeout(pageTimeout);
      const { username, password } = credentials();
      const items = new ItemsPage(page);

      await test.step('1. click Items in the navigation without being signed in', async () => {
        await page.goto(`${baseUrl}/`);
        await page.getByTestId('nav-items').click();
        await expect(page).toHaveURL(`${baseUrl}/items`);
      });

      await test.step('2. the Items page shows the hint and the not-signed-in status', async () => {
        await expect.soft(items.heading).toBeVisible();
        await expect.soft(items.hint).toHaveText(HINT);
        await expect.soft(items.userStatus).toHaveText(NOT_SIGNED_IN);
      });

      await test.step('3. sign in from the Login link', async () => {
        await page.getByTestId('nav-login').click();
        await expect(page).toHaveURL(`${baseUrl}/login`);
        await signIn(page, username, password);
        await expect(page).toHaveURL(`${baseUrl}/items`);
      });

      await test.step('4. the Items page shows the hint and the signed-in status', async () => {
        await expect(items.heading).toBeVisible();
        await expect(items.hint).toHaveText(HINT);
        await expect(items.userStatus).toHaveText(`Signed in as ${username}`);
        await expect(items.form).toBeVisible();
        await expect(items.nameInput).toBeVisible();
      });
    } finally {
      await context.close();
    }
  });
});
