// Contract tests for POST /api/invitations and the invitation email it sends (checked in Mailpit).
// Started from a Skyramp contract draft of POST /api/invitations.
import assert from "assert";
import { test, SkyrampClient, checkSchema, getBaseUrl, getResponseValue } from "@skyramp/skyramp";
import { invitationEmailTo, normaliseText, psql, removeInvitations, uniqueInvitee } from "../support/team-app";

// URL for test requests
const URL = getBaseUrl("SKYRAMP_TEST_SERVICE_URL_API", "http://localhost:3000");

const GENERIC_SUBJECT = "You are invited to the team";
const GENERIC_OPENING = "You have been invited to join the team.";
const EXPIRY_NOTICE = "This invitation expires in 7 days.";

// Every invitee address a test sends, so afterEach can remove its rows and mail.
let sent: string[] = [];

test.afterEach(async () => {
  await removeInvitations(sent);
  sent = [];
});

/** POST /api/invitations with this body (a JSON object, sent as is), its email made run-unique beforehand. */
async function createInvitation(body: Record<string, unknown>) {
  // Invocation of Skyramp Client
  const client = new SkyrampClient();
  // The team API takes no authentication.
  const headers: Record<string, string> = {};
  sent.push(String(body.email));
  // Execute Request
  return client.sendRequest({
    url: URL,
    path: "/api/invitations",
    method: "POST",
    body: JSON.stringify(body),
    headers: headers,
  });
}

test.describe("invitation email", () => {
  test("names the inviter in the subject", async () => {
    const email = uniqueInvitee("tb-invite-named");
    const response = await createInvitation({ email, invitedBy: "Sam" });
    assert.strictEqual(response.statusCode, 201, "status code");

    const mail = await invitationEmailTo(email);
    assert.strictEqual(mail.Subject, "Sam invited you to the team");
  });

  test("keeps non-ASCII letters, commas and quotes of the inviter name in the subject", async () => {
    for (const invitedBy of ["Zoë Ångström", `Lee, "Sam" O'Neil`]) {
      const email = uniqueInvitee("tb-invite-special");
      const response = await createInvitation({ email, invitedBy });
      assert.strictEqual(response.statusCode, 201, `status code for invitedBy ${invitedBy}`);

      const mail = await invitationEmailTo(email);
      assert.strictEqual(mail.Subject, `${invitedBy} invited you to the team`);
    }
  });

  test("opens the body by naming the inviter", async () => {
    const email = uniqueInvitee("tb-invite-body");
    const response = await createInvitation({ email, invitedBy: "Sam" });
    assert.strictEqual(response.statusCode, 201, "status code");

    const mail = await invitationEmailTo(email);
    const text = normaliseText(mail.Text);
    assert.ok(
      text.startsWith("Sam invited you to join the team."),
      `email text should open with "Sam invited you to join the team.", got ${JSON.stringify(text)}`,
    );
  });

  test("ends a named invitation with the 7-day expiry notice after a blank line", async () => {
    const email = uniqueInvitee("tb-invite-expiry-named");
    const response = await createInvitation({ email, invitedBy: "Kim" });
    assert.strictEqual(response.statusCode, 201, "status code");

    const mail = await invitationEmailTo(email);
    assert.strictEqual(normaliseText(mail.Text), `Kim invited you to join the team.\n\n${EXPIRY_NOTICE}`);
  });

  test("keeps the generic subject and opening line without an inviter", async () => {
    const email = uniqueInvitee("tb-invite-generic");
    const response = await createInvitation({ email });
    assert.strictEqual(response.statusCode, 201, "status code");
    assert.strictEqual(getResponseValue(response, "invited_by"), null, "invited_by");

    const mail = await invitationEmailTo(email);
    assert.strictEqual(mail.Subject, GENERIC_SUBJECT);
    const text = normaliseText(mail.Text);
    assert.ok(text.startsWith(GENERIC_OPENING), `email text should open with "${GENERIC_OPENING}", got ${JSON.stringify(text)}`);
  });

  test("treats an empty or null inviter the same as a missing one", async () => {
    const variants: [string, Record<string, unknown>][] = [
      ["missing", {}],
      ["empty string", { invitedBy: "" }],
      ["null", { invitedBy: null }],
    ];
    for (const [label, extra] of variants) {
      const email = uniqueInvitee("tb-invite-noname");
      const response = await createInvitation({ email, ...extra });
      assert.strictEqual(response.statusCode, 201, `status code with invitedBy ${label}`);
      assert.ok(checkSchema(response, `{"invited_by": null}`), `invited_by should be present and null with invitedBy ${label}`);
      assert.strictEqual(getResponseValue(response, "invited_by"), null, `invited_by with invitedBy ${label}`);

      const mail = await invitationEmailTo(email);
      assert.strictEqual(mail.Subject, GENERIC_SUBJECT, `subject with invitedBy ${label}`);
      const text = normaliseText(mail.Text);
      assert.ok(text.startsWith(GENERIC_OPENING), `email text with invitedBy ${label} should open with "${GENERIC_OPENING}", got ${JSON.stringify(text)}`);
    }
  });

  test("ends the generic invitation with the 7-day expiry notice after a blank line", async () => {
    const email = uniqueInvitee("tb-invite-expiry-generic");
    const response = await createInvitation({ email });
    assert.strictEqual(response.statusCode, 201, "status code");

    const mail = await invitationEmailTo(email);
    assert.strictEqual(normaliseText(mail.Text), `${GENERIC_OPENING}\n\n${EXPIRY_NOTICE}`);
  });

  test("answers and stores the invitation as before", async () => {
    const email = uniqueInvitee("tb-invite-saved");
    const response = await createInvitation({ email, invitedBy: "Sam" });

    // Expected Response Body
    const expectedInvitationsPostResponseBody = `{
        "email": "${email}",
        "emailed": true,
        "id": 1,
        "invited_by": "Sam"
    }`;
    assert.strictEqual(response.statusCode, 201, "status code");
    assert.ok(checkSchema(response, expectedInvitationsPostResponseBody), "schema should match");
    const body = JSON.parse(String(response.responseBody));
    assert.deepStrictEqual(Object.keys(body).sort(), ["email", "emailed", "id", "invited_by"]);
    assert.strictEqual(typeof body.id, "number", "id is a number");
    assert.strictEqual(body.email, email);
    assert.strictEqual(body.invited_by, "Sam");
    assert.strictEqual(body.emailed, true);

    assert.strictEqual(psql(`SELECT invited_by FROM invitations WHERE id = ${Number(body.id)}`), "Sam", "stored invited_by");
  });
});

test.describe("API with database and SMTP configured", () => {
  test("reports health with email on and serves the seeded member", async () => {
    const client = new SkyrampClient();
    const health = await client.sendRequest({ url: URL, path: "/health", method: "GET" });
    assert.strictEqual(health.statusCode, 200, "health status code");
    assert.deepStrictEqual(JSON.parse(String(health.responseBody)), { status: "ok", email: "on" });

    const items = await client.sendRequest({ url: URL, path: "/api/items", method: "GET" });
    assert.strictEqual(items.statusCode, 200, "items status code");
    const names = (JSON.parse(String(items.responseBody)).items as { name: string }[]).map((item) => item.name);
    assert.ok(names.includes("Seed Member"), `items should include Seed Member, got ${JSON.stringify(names)}`);
  });
});
