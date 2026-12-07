import { expect, type Page } from "@playwright/test";

/** The login the run provides for the browser tests: read from the environment, never written down here. */
export function uiLogin(): { email: string; password: string } {
  const email = process.env.SKYRAMP_UI_USERNAME;
  const password = process.env.SKYRAMP_UI_PASSWORD;
  if (!email || !password) {
    throw new Error("SKYRAMP_UI_USERNAME and SKYRAMP_UI_PASSWORD must be set: these tests sign in through the login form");
  }
  return { email, password };
}

/** Signs in through /login and waits for the redirect to /items and the sign-in status line. */
export async function signInThroughLoginForm(page: Page, baseUrl: string): Promise<string> {
  const { email, password } = uiLogin();
  await page.goto(`${baseUrl}/login`);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(`${baseUrl}/items`);
  await expect(page.getByTestId("user-status")).toHaveText(`Signed in as ${email}`);
  return email;
}
