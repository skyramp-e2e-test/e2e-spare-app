// Sign-in page hint: the login page points the user at the README test user, keeps the
// wrong-credentials error working, and that test user signs in from it.
// Started from Skyramp walk recordings; credentials come from the environment only.
import { test, expect, getBaseUrl, newSkyrampPlaywrightPage } from "@skyramp/skyramp";
import type { Page } from "@playwright/test";

const baseUrl = getBaseUrl("SKYRAMP_TEST_BASE_URL", "http://localhost:3000");
const HINT = "Use the test user from the README.";
const ERROR = "Invalid email or password.";
const WRONG_PASSWORD = "wrongpass";

function credentials(): { email: string; password: string } {
  const email = process.env.SKYRAMP_UI_USERNAME;
  const password = process.env.SKYRAMP_UI_PASSWORD;
  if (!email || !password) {
    throw new Error("SKYRAMP_UI_USERNAME and SKYRAMP_UI_PASSWORD must be set to the README test user");
  }
  return { email, password };
}

async function submitLogin(page: Page, email: string, password: string): Promise<void> {
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

async function expectHintBetweenHeadingAndForm(page: Page): Promise<void> {
  const heading = page.getByRole("heading", { name: "Sign in", level: 1 });
  const hint = page.getByTestId("login-hint");
  const form = page.getByTestId("login-form");
  await expect.soft(heading).toBeVisible();
  await expect.soft(hint).toBeVisible();
  await expect.soft(hint).toHaveText(HINT);
  await expect.soft(form).toBeVisible();
  // The hint sits below the heading and above the form.
  const headingEl = await heading.elementHandle();
  const formEl = await form.elementHandle();
  const order = await hint.evaluate(
    (el, [h1, formNode]) => ({
      afterHeading: !!h1 && !!(h1.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING),
      beforeForm: !!formNode && !!(el.compareDocumentPosition(formNode) & Node.DOCUMENT_POSITION_FOLLOWING),
    }),
    [headingEl, formEl] as const,
  );
  expect.soft(order).toEqual({ afterHeading: true, beforeForm: true });
}

async function expectSignedInOnItems(page: Page, email: string): Promise<void> {
  await expect(page).toHaveURL(`${baseUrl}/items`);
  await expect.soft(page.getByRole("heading", { name: "Items", level: 1 })).toBeVisible();
  await expect.soft(page.getByTestId("user-status")).toHaveText(`Signed in as ${email}`);
  await expect.soft(page.getByTestId("logout-button")).toHaveText("Sign out");
}

test.describe("sign-in page hint", () => {
  test.beforeEach(async ({ page }) => {
    page.setDefaultTimeout(15000);
  });

  test("opening the sign-in page from the nav shows the hint between the heading and the form", async ({ page }) => {
    page = newSkyrampPlaywrightPage(page);
    await page.goto(`${baseUrl}/`);
    await page.getByTestId("nav-login").click();
    await expect(page).toHaveURL(`${baseUrl}/login`);
    await expectHintBetweenHeadingAndForm(page);
    await expect.soft(page.getByTestId("login-error")).toBeHidden();
  });

  test("the hint stays visible next to the error after a wrong password", async ({ page }) => {
    page = newSkyrampPlaywrightPage(page);
    const { email } = credentials();
    await page.goto(`${baseUrl}/login`);
    await submitLogin(page, email, WRONG_PASSWORD);
    await expect(page).toHaveURL(`${baseUrl}/login?error=1`);
    await expect.soft(page.getByTestId("login-error")).toBeVisible();
    await expect.soft(page.getByTestId("login-error")).toHaveText(ERROR);
    await expect.soft(page.getByTestId("login-hint")).toBeVisible();
    await expect.soft(page.getByTestId("login-hint")).toHaveText(HINT);
  });

  test("the README test user signs in from the sign-in page", async ({ page }) => {
    page = newSkyrampPlaywrightPage(page);
    const { email, password } = credentials();
    await page.goto(`${baseUrl}/login`);
    await submitLogin(page, email, password);
    await expectSignedInOnItems(page, email);
  });

  test("journey: sign in with the test user the hint points to", async ({ page }) => {
    page = newSkyrampPlaywrightPage(page);
    const { email, password } = credentials();
    await test.step("1. open the sign-in page from the navigation", async () => {
      await page.goto(`${baseUrl}/`);
      await page.getByTestId("nav-login").click();
      await expect(page).toHaveURL(`${baseUrl}/login`);
    });
    await test.step("2. read the sign-in page: heading, hint above the form, no error", async () => {
      await expectHintBetweenHeadingAndForm(page);
      await expect.soft(page.getByTestId("login-error")).toBeHidden();
    });
    await test.step("3. sign in with the README test user", async () => {
      await submitLogin(page, email, password);
      await expect(page).toHaveURL(`${baseUrl}/items`);
    });
    await test.step("4. the items page shows the signed-in user and Sign out", async () => {
      await expectSignedInOnItems(page, email);
      await page.reload();
      await expectSignedInOnItems(page, email);
    });
  });

  test("journey: mistype the password, see the error with the hint, then sign in", async ({ page }) => {
    page = newSkyrampPlaywrightPage(page);
    const { email, password } = credentials();
    await test.step("1. open the sign-in page from the navigation", async () => {
      await page.goto(`${baseUrl}/`);
      await page.getByTestId("nav-login").click();
      await expect(page).toHaveURL(`${baseUrl}/login`);
      await expect.soft(page.getByTestId("login-hint")).toHaveText(HINT);
    });
    await test.step("2. a wrong password shows the error together with the hint", async () => {
      await submitLogin(page, email, WRONG_PASSWORD);
      await expect(page).toHaveURL(`${baseUrl}/login?error=1`);
      await expect.soft(page.getByTestId("login-error")).toBeVisible();
      await expect.soft(page.getByTestId("login-error")).toHaveText(ERROR);
      await expect.soft(page.getByTestId("login-hint")).toBeVisible();
      await expect.soft(page.getByTestId("login-hint")).toHaveText(HINT);
    });
    await test.step("3. sign in with the README test user", async () => {
      await submitLogin(page, email, password);
      await expect(page).toHaveURL(`${baseUrl}/items`);
    });
    await test.step("4. the items page shows the signed-in user", async () => {
      await expectSignedInOnItems(page, email);
      await page.reload();
      await expectSignedInOnItems(page, email);
    });
  });
});
