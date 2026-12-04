// POST /api/invitations with an invitedBy object whose toString is not a function: the endpoint stored such
// values before the email named the inviter, and building the email from it must not take the API down.
// Its own file: when it fails, the API process has exited, so run it after the other API tests.
import assert from "assert";
import { test, SkyrampClient, getBaseUrl } from "@skyramp/skyramp";
import { psql, removeInvitations, uniqueInvitee } from "../support/team-app";

const URL = getBaseUrl("SKYRAMP_TEST_SERVICE_URL_API", "http://localhost:3000");

let email = "";

test.afterEach(async () => {
  if (email) await removeInvitations([email]);
});

test("answers an invitation whose inviter is an object without a server error and stays up", async () => {
  test.setTimeout(20_000);
  const client = new SkyrampClient();
  email = uniqueInvitee("tb-crash");
  const body = `{"email":"${email}","invitedBy":{"toString":1}}`;

  const answer = await Promise.race([
    client
      .sendRequest({ url: URL, path: "/api/invitations", method: "POST", body, headers: {} })
      .then((response) => ({ response, error: undefined as unknown }))
      .catch((error: unknown) => ({ response: undefined, error })),
    new Promise<{ response: undefined; error: unknown }>((resolve) =>
      setTimeout(() => resolve({ response: undefined, error: new Error("no answer within 5s") }), 5000),
    ),
  ]);
  assert.ok(answer.response, `POST /api/invitations got no HTTP answer: ${String(answer.error)}`);
  const status = answer.response.statusCode;
  assert.ok(status === 201 || status === 400, `expected 201 (stored as before) or 400 (refused), got ${status}`);
  if (status === 400) {
    assert.strictEqual(psql(`SELECT count(*) FROM invitations WHERE email = '${email}'`), "0", "a refused invitation is not stored");
  }

  const health = await client.sendRequest({ url: URL, path: "/health", method: "GET" });
  assert.strictEqual(health.statusCode, 200, "health status code");
  assert.strictEqual(JSON.parse(String(health.responseBody)).status, "ok");
});
