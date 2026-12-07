// Sign-in page hint: the hint under the "Sign in" heading, and signing in around it.
// Recorded with the Skyramp walk helper, then fitted to the plan's journeys and cases.
import { test, expect, getBaseUrl, newSkyrampPlaywrightPage } from "@skyramp/skyramp";
import type { Page } from "@playwright/test";

const pageTimeout = 15000;
const HINT = "Use the test user from the README.";
const ERROR = "Invalid email or password.";

// URL for test requests
const baseUrl = getBaseUrl("SKYRAMP_TEST_BASE_URL", "http://localhost:3000");

test.use({
  viewport: { width: 1280, height: 900 },
});

// The seeded test user (README "Test user"); read from the run's login variables.
function credentials(): { email: string; password: string } {
  const email = process.env.SKYRAMP_UI_USERNAME;
  const password = process.env.SKYRAMP_UI_PASSWORD;
  if (!email || !password) {
    throw new Error("SKYRAMP_UI_USERNAME and SKYRAMP_UI_PASSWORD must be set: these tests sign in as the test user");
  }
  return { email, password };
}

async function openSignInFromNav(page: Page): Promise<void> {
  await page.goto(`${baseUrl}/`);
  await page.getByTestId("nav-login").click();
  await expect(page).toHaveURL(`${baseUrl}/login`);
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
}

async function submitSignIn(page: Page, email: string, password: string): Promise<void> {
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

// Hint is visible, reads exactly the hint text, and sits between the heading and the form.
async function expectHintBetweenHeadingAndForm(page: Page): Promise<void> {
  const heading = page.getByRole("heading", { name: "Sign in" });
  const hint = page.getByTestId("login-hint");
  const form = page.getByTestId("login-form");
  await expect.soft(hint).toBeVisible();
  await expect.soft(hint).toHaveText(HINT);
  const headingBox = await heading.boundingBox();
  const hintBox = await hint.boundingBox();
  const formBox = await form.boundingBox();
  expect.soft(hintBox, "hint has a box on the page").not.toBeNull();
  if (headingBox && hintBox && formBox) {
    expect.soft(hintBox.y, "hint is below the heading").toBeGreaterThanOrEqual(headingBox.y + headingBox.height);
    expect.soft(hintBox.y + hintBox.height, "hint is above the form").toBeLessThanOrEqual(formBox.y);
  }
}

test.describe("sign-in page hint", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(60000);
    page.setDefaultTimeout(pageTimeout);
  });

  test("user reads the hint on the sign-in page and signs in with the test user", async ({ page }) => {
    // Wrap playwright page with Skyramp page
    page = newSkyrampPlaywrightPage(page);
    const { email, password } = credentials();

    await test.step("1. clicks Login in the nav and the Sign in page opens", async () => {
      await openSignInFromNav(page);
    });

    await test.step("2. reads the hint under the heading, with no error shown", async () => {
      await expectHintBetweenHeadingAndForm(page);
      await expect.soft(page.getByTestId("login-error")).toBeHidden();
    });

    await test.step("3. enters the test user and clicks Sign in, landing on /items", async () => {
      await submitSignIn(page, email, password);
      await expect(page).toHaveURL(`${baseUrl}/items`);
    });

    await test.step("4. sees it is signed in as the test user, with a Sign out button", async () => {
      await expect.soft(page.getByTestId("user-status")).toHaveText(`Signed in as ${email}`);
      await expect.soft(page.getByTestId("logout-button")).toHaveText("Sign out");
      await expect.soft(page.getByTestId("logout-button")).toBeVisible();
    });
  });

  test("user signs in with a wrong password and sees the error with the hint still shown", async ({ page }) => {
    // Wrap playwright page with Skyramp page
    page = newSkyrampPlaywrightPage(page);
    const { email } = credentials();

    await test.step("1. clicks Login in the nav and sees the Sign in page with the hint", async () => {
      await openSignInFromNav(page);
      await expect.soft(page.getByTestId("login-hint")).toHaveText(HINT);
    });

    await test.step("2. enters a wrong password and clicks Sign in, staying on /login?error=1", async () => {
      await submitSignIn(page, email, "wrong-password");
      await expect(page).toHaveURL(`${baseUrl}/login?error=1`);
    });

    await test.step("3. sees the error and the hint, with the sign-in form still there", async () => {
      await expect.soft(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
      await expect.soft(page.getByTestId("login-error")).toBeVisible();
      await expect.soft(page.getByTestId("login-error")).toHaveText(ERROR);
      await expect.soft(page.getByTestId("login-hint")).toBeVisible();
      await expect.soft(page.getByTestId("login-hint")).toHaveText(HINT);
      const form = page.getByTestId("login-form");
      await expect.soft(form.getByLabel("Email")).toBeVisible();
      await expect.soft(form.getByLabel("Password")).toBeVisible();
      await expect.soft(form.getByRole("button", { name: "Sign in" })).toBeVisible();
      await expect.soft(page.getByTestId("user-status")).toHaveCount(0);
    });
  });

  test("the hint shows under the Sign in heading, above the form", async ({ page }) => {
    // Wrap playwright page with Skyramp page
    page = newSkyrampPlaywrightPage(page);
    await openSignInFromNav(page);
    await expectHintBetweenHeadingAndForm(page);
    // Exactly one hint on the page.
    await expect(page.getByText(HINT)).toHaveCount(1);
  });

  test("the hint stays shown next to the invalid-credentials error", async ({ page }) => {
    // Wrap playwright page with Skyramp page
    page = newSkyrampPlaywrightPage(page);
    const { email } = credentials();
    await openSignInFromNav(page);
    await submitSignIn(page, email, "wrong-password");
    await expect(page).toHaveURL(`${baseUrl}/login?error=1`);
    await expect.soft(page.getByTestId("login-error")).toBeVisible();
    await expect.soft(page.getByTestId("login-error")).toHaveText(ERROR);
    await expect.soft(page.getByTestId("login-hint")).toBeVisible();
    await expect.soft(page.getByTestId("login-hint")).toHaveText(HINT);
  });

  test("signing in with the test user from the login page lands on /items signed in", async ({ page }) => {
    // Wrap playwright page with Skyramp page
    page = newSkyrampPlaywrightPage(page);
    const { email, password } = credentials();
    await openSignInFromNav(page);
    await submitSignIn(page, email, password);
    await expect(page).toHaveURL(`${baseUrl}/items`);
    await expect(page.getByTestId("user-status")).toHaveText(`Signed in as ${email}`);
  });
});
