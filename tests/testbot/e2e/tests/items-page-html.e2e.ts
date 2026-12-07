// GET /items serves the page with the hint exactly once, between the heading and the sign-in status.
import { test, SkyrampClient, getBaseUrl } from "@skyramp/skyramp";
import assert from "assert";

// URL for test requests
const URL = getBaseUrl("SKYRAMP_TEST_BASE_URL", "http://localhost:3000");

const HINT_MARKUP = '<p class="hint" data-testid="items-hint">Add an item to start your list.</p>';

function authHeaders(): Record<string, string> {
  const headers: Record<string, string> = {};
  if (process.env.SKYRAMP_TEST_TOKEN && process.env.SKYRAMP_TEST_TOKEN != "") {
    headers["Authorization"] = "Bearer " + process.env.SKYRAMP_TEST_TOKEN;
  }
  return headers;
}

function header(response: any, name: string): string {
  const entry = Object.entries(response.responseHeaders || {}).find(([k]) => k.toLowerCase() === name);
  return entry ? String(entry[1]) : "";
}

function assertHintOnce(body: string) {
  const count = body.split(HINT_MARKUP).length - 1;
  assert.strictEqual(count, 1, "hint markup appears exactly once");
  assert.strictEqual((body.match(/data-testid="items-hint"/g) || []).length, 1, "one items-hint element");
  const h1 = body.indexOf("<h1>Items</h1>");
  const hint = body.indexOf(HINT_MARKUP);
  const status = body.indexOf('data-testid="user-status"');
  assert.ok(h1 >= 0, "page has <h1>Items</h1>");
  assert.ok(status >= 0, "page has the user-status element");
  assert.ok(h1 < hint, "hint comes after <h1>Items</h1>");
  assert.ok(hint < status, "hint comes before the user-status element");
}

test.describe("GET /items page markup", () => {
  test("serves the hint once without a session cookie", async () => {
    const client = new SkyrampClient();
    const itemsGetResponse: any = await client.sendRequest({
      url: URL,
      path: "/items",
      method: "GET",
      headers: authHeaders(),
    });
    assert.strictEqual(itemsGetResponse.statusCode, 200, "status code");
    assert.match(header(itemsGetResponse, "content-type"), /^text\/html/);
    assertHintOnce(String(itemsGetResponse.responseBody));
  });

  test("serves the hint once with the session cookie from POST /login", async () => {
    const email = process.env.SKYRAMP_UI_USERNAME;
    const password = process.env.SKYRAMP_UI_PASSWORD;
    assert.ok(email && password, "SKYRAMP_UI_USERNAME and SKYRAMP_UI_PASSWORD must be set");
    const client = new SkyrampClient();
    const loginResponse: any = await client.sendRequest({
      url: URL,
      path: "/login",
      method: "POST",
      headers: authHeaders(),
      formParams: { email, password },
    });
    assert.strictEqual(loginResponse.statusCode, 303, "login redirects");
    assert.strictEqual(header(loginResponse, "location"), "/items");
    const session = loginResponse.cookies?.session;
    assert.ok(session, "login sets the session cookie");

    const itemsGetResponse: any = await client.sendRequest({
      url: URL,
      path: "/items",
      method: "GET",
      headers: authHeaders(),
      cookies: { session },
    });
    assert.strictEqual(itemsGetResponse.statusCode, 200, "status code");
    assert.match(header(itemsGetResponse, "content-type"), /^text\/html/);
    assertHintOnce(String(itemsGetResponse.responseBody));
  });
});
