// The sign-in page as the server serves it: the built page carries the new hint.
// Started from a Skyramp contract draft for GET /login.
import { test, SkyrampClient, getBaseUrl } from "@skyramp/skyramp";
import assert from "assert";

// URL for test requests
const URL = getBaseUrl("SKYRAMP_TEST_BASE_URL", "http://localhost:3000");

test("GET /login serves the sign-in page with the test-user hint", async () => {
  // Invocation of Skyramp Client
  const client = new SkyrampClient();
  // Definition of authentication header
  const headers: Record<string, string> = {};
  if (process.env.SKYRAMP_TEST_TOKEN && process.env.SKYRAMP_TEST_TOKEN != "") {
    headers["Authorization"] = "Bearer " + process.env.SKYRAMP_TEST_TOKEN;
  }

  // Execute Request
  const loginGetResponse = await client.sendRequest({
    url: URL,
    path: "/login",
    method: "GET",
    headers: headers,
  });

  assert.strictEqual(loginGetResponse.statusCode, 200, "status code");
  const contentType = Object.entries(loginGetResponse.responseHeaders ?? {}).find(
    ([name]) => name.toLowerCase() === "content-type",
  )?.[1];
  assert.match(String(contentType), /^text\/html/, "content-type");
  const body = String(loginGetResponse.responseBody);
  assert.ok(
    body.includes('<p class="hint" data-testid="login-hint">Use the test user from the README.</p>'),
    "body has the hint paragraph with its text",
  );
  // The hint sits after the heading and before the error and the form.
  const heading = body.indexOf("<h1>Sign in</h1>");
  const hint = body.indexOf('data-testid="login-hint"');
  const form = body.indexOf('data-testid="login-form"');
  assert.ok(heading >= 0 && hint > heading && form > hint, "order: heading, hint, form");
});
