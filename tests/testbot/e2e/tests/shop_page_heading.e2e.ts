// Contract test for the shop page as the web server serves it: GET / answers the HTML
// whose main heading names stock levels, with the middle dot sent as UTF-8.
// Drafted with Skyramp (contract, GET /), then strengthened to the requirement.
import { test, SkyrampClient, getBaseUrl } from "@skyramp/skyramp";
import assert from "assert";

// URL for test requests
const URL = getBaseUrl("SKYRAMP_TEST_BASE_URL", "http://localhost:8080");

test("GET / serves the shop page with the heading Shop · stock levels in UTF-8", async () => {
    // Invocation of Skyramp Client
    const client = new SkyrampClient();
    // The shop page needs no authentication
    const headers: Record<string, string> = {};

    // Execute Request
    const endpointGetResponse = await client.sendRequest({
        url: URL,
        path: "/",
        method: "GET",
        headers: headers,
    });

    assert.strictEqual(endpointGetResponse.statusCode, 200, "status code");
    const responseHeaders = Object.fromEntries(
        Object.entries(endpointGetResponse.responseHeaders ?? {}).map(([k, v]) => [k.toLowerCase(), String(v)]),
    );
    assert.match(responseHeaders["content-type"] ?? "", /^text\/html\b/, "content-type");

    const body = endpointGetResponse.responseBody ?? "";
    // U+00B7 MIDDLE DOT, sent as the UTF-8 bytes C2 B7
    assert.ok(body.includes("<h1>Shop · stock levels</h1>"), "body has <h1>Shop · stock levels</h1>");
    assert.ok(
        Buffer.from(body, "utf8").includes(Buffer.from([0x53, 0x68, 0x6f, 0x70, 0x20, 0xc2, 0xb7, 0x20])),
        "the middle dot is encoded as C2 B7",
    );
    assert.ok(!body.includes("Â·"), "no mojibake Â·");
    assert.ok(!body.includes("<h1>Shop</h1>"), "the old <h1>Shop</h1> is gone");
    assert.strictEqual((body.match(/<h1[\s>]/g) ?? []).length, 1, "exactly one <h1>");
});
