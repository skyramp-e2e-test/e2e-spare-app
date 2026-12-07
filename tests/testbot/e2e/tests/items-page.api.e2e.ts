// GET /items serves the Items page with the hint, as built by the page build. Started from a Skyramp contract draft.
import { test, SkyrampClient, getBaseUrl } from "@skyramp/skyramp";
import assert from "assert";

const URL = getBaseUrl("SKYRAMP_TEST_BASE_URL", "http://localhost:3000");

function countOccurrences(text: string, needle: string): number {
  return text.split(needle).length - 1;
}

function header(headers: { [name: string]: string } | undefined, name: string): string {
  const key = Object.keys(headers || {}).find((k) => k.toLowerCase() === name);
  return key ? String(headers![key]) : "";
}

test("GET /items serves the Items page HTML with the hint once, beside the add form and the list", async () => {
  const client = new SkyrampClient();
  // No cookie: the page is served to everyone.
  const itemsGetResponse = await client.sendRequest({
    url: URL,
    path: "/items",
    method: "GET",
    headers: {},
  });

  assert.strictEqual(itemsGetResponse.statusCode, 200, "status code");
  assert.match(header(itemsGetResponse.responseHeaders, "content-type"), /^text\/html/, "content-type");
  const body = String(itemsGetResponse.responseBody || "");
  assert.strictEqual(countOccurrences(body, 'data-testid="items-hint"'), 1, "items-hint occurrences");
  assert.match(body, /<p class="hint" data-testid="items-hint">Add your first item below\.<\/p>/, "hint text");
  assert.strictEqual(countOccurrences(body, 'data-testid="add-item-form"'), 1, "add-item-form occurrences");
  assert.strictEqual(countOccurrences(body, 'data-testid="items-list"'), 1, "items-list occurrences");
});
