// Started from a Skyramp v1.3.56 contract test draft for POST /api/invitations, then extended to read the
// invitation email the API sends from Mailpit and check its subject, body, sender and recipient.

// Import of required libraries
import { test, SkyrampClient, checkSchema, getResponseValue, getBaseUrl, uniqueSuffix } from "@skyramp/skyramp";
import { expect } from "@playwright/test";
import assert from "assert";

// URL for test requests
const URL = getBaseUrl("SKYRAMP_TEST_SERVICE_URL_API", "http://localhost:3000");
const MAILPIT = getBaseUrl("SKYRAMP_TEST_SERVICE_URL_MAILPIT", "http://localhost:8025");

type MailpitMessage = {
    ID: string;
    Subject: string;
    Text: string;
    From: { Address: string; Name: string };
    To: { Address: string; Name: string }[];
};

// Sends POST /api/invitations with the given body, the email made unique to this run.
async function postInvitation(body: Record<string, unknown>) {
    // Invocation of Skyramp Client
    const client = new SkyrampClient();
    // The API takes no authentication header
    const headers: Record<string, string> = {};
    const email = uniqueSuffix(String(body.email));
    // Execute Request
    const response = await client.sendRequest({
        url: URL,
        path: "/api/invitations",
        method: "POST",
        body: JSON.stringify(body),
        headers: headers,
        dataOverride: { email: email },
    });
    return { response, email };
}

async function searchMailpit(recipient: string) {
    const res = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent("to:" + recipient)}`);
    assert.strictEqual(res.status, 200, "mailpit search status");
    return (await res.json()) as { messages_count: number; messages: { ID: string }[] };
}

// Waits until Mailpit has caught a message to the recipient, then returns the full message.
async function readOnlyEmailTo(recipient: string): Promise<MailpitMessage> {
    await expect.poll(async () => (await searchMailpit(recipient)).messages_count, { timeout: 5000 }).toBeGreaterThan(0);
    const found = await searchMailpit(recipient);
    assert.strictEqual(found.messages_count, 1, "exactly one email to " + recipient);
    const res = await fetch(`${MAILPIT}/api/v1/message/${found.messages[0].ID}`);
    assert.strictEqual(res.status, 200, "mailpit message status");
    return (await res.json()) as MailpitMessage;
}

// Mailpit returns the text body with CRLF line endings.
const normalised = (text: string) => text.replace(/\r\n/g, "\n");

test.describe("invitation email names the inviter", () => {
    test("invitation with an inviter is answered 201 with the stored record", async () => {
        const { response, email } = await postInvitation({ email: "probe1@probe.test", invitedBy: "Sam" });

        // Expected Response Body
        const expectedInvitationsPostResponseBody = `{
            "email": "probe1@probe.test",
            "emailed": true,
            "id": 7,
            "invited_by": "Sam"
        }`;
        assert.strictEqual(response.statusCode, 201, "status code");
        assert.ok(checkSchema(response, expectedInvitationsPostResponseBody), "schema should match");
        assert.strictEqual(typeof getResponseValue(response, "id"), "number", "id is numeric");
        assert.strictEqual(getResponseValue(response, "email"), email);
        assert.strictEqual(getResponseValue(response, "invited_by"), "Sam");
        assert.strictEqual(getResponseValue(response, "emailed"), true);
    });

    test("subject names the inviter", async () => {
        const { response, email } = await postInvitation({ email: "probe1@probe.test", invitedBy: "Sam" });
        assert.strictEqual(response.statusCode, 201, "status code");
        assert.strictEqual(getResponseValue(response, "emailed"), true);
        const message = await readOnlyEmailTo(email);
        assert.strictEqual(message.Subject, "Sam invited you to the team");
    });

    test("body opens by naming the inviter instead of the generic sentence", async () => {
        const { response, email } = await postInvitation({ email: "probe1@probe.test", invitedBy: "Sam" });
        assert.strictEqual(response.statusCode, 201, "status code");
        const text = normalised((await readOnlyEmailTo(email)).Text);
        assert.ok(text.startsWith("Sam invited you to join the team."), "body starts with the inviter: " + JSON.stringify(text));
        assert.ok(!text.includes("You have been invited to join the team."), "no generic sentence: " + JSON.stringify(text));
    });

    test("body with an inviter ends with the 7-day expiry after a blank line", async () => {
        const { response, email } = await postInvitation({ email: "probe1@probe.test", invitedBy: "Sam" });
        assert.strictEqual(response.statusCode, 201, "status code");
        const text = normalised((await readOnlyEmailTo(email)).Text).trimEnd();
        assert.strictEqual(text, "Sam invited you to join the team.\n\nThis invitation expires in 7 days.");
    });

    test("an object inviter is refused, or the email names the inviter the API stored", async () => {
        const { response, email } = await postInvitation({ email: "probe1@probe.test", invitedBy: { name: "Sam" } });
        if (response.statusCode === 400) {
            assert.strictEqual((await searchMailpit(email)).messages_count, 0, "no email for a refused invitation");
            return;
        }
        assert.strictEqual(response.statusCode, 201, "status code is 400 or 201");
        const invitedBy = getResponseValue(response, "invited_by");
        const message = await readOnlyEmailTo(email);
        assert.ok(!message.Subject.includes("[object Object]"), "subject: " + message.Subject);
        assert.strictEqual(message.Subject, invitedBy + " invited you to the team");
    });
});

test.describe("invitation email without an inviter keeps the generic wording", () => {
    async function storedWithNoInviterAndGenericSubject(body: Record<string, unknown>) {
        const { response, email } = await postInvitation(body);
        assert.strictEqual(response.statusCode, 201, "status code");
        assert.strictEqual(getResponseValue(response, "email"), email);
        assert.strictEqual(JSON.parse(response.responseBody).invited_by, null);
        assert.strictEqual(getResponseValue(response, "emailed"), true);
        const message = await readOnlyEmailTo(email);
        assert.strictEqual(message.Subject, "You are invited to the team");
    }

    async function bodyOpensWithGenericSentence(body: Record<string, unknown>) {
        const { response, email } = await postInvitation(body);
        assert.strictEqual(response.statusCode, 201, "status code");
        const text = normalised((await readOnlyEmailTo(email)).Text);
        assert.ok(text.startsWith("You have been invited to join the team."), "generic body: " + JSON.stringify(text));
    }

    test("inviter missing: stored with no inviter and the subject is generic", async () => {
        await storedWithNoInviterAndGenericSubject({ email: "probe2@probe.test" });
    });

    test("inviter missing: body opens with the generic sentence", async () => {
        await bodyOpensWithGenericSentence({ email: "probe2@probe.test" });
    });

    test("inviter empty: stored with no inviter and the subject is generic", async () => {
        await storedWithNoInviterAndGenericSubject({ email: "probe2@probe.test", invitedBy: "" });
    });

    test("inviter empty: body opens with the generic sentence", async () => {
        await bodyOpensWithGenericSentence({ email: "probe2@probe.test", invitedBy: "" });
    });

    test("inviter null: stored with no inviter and the subject is generic", async () => {
        await storedWithNoInviterAndGenericSubject({ email: "probe2@probe.test", invitedBy: null });
    });

    test("inviter null: body opens with the generic sentence", async () => {
        await bodyOpensWithGenericSentence({ email: "probe2@probe.test", invitedBy: null });
    });

    test("body without an inviter ends with the 7-day expiry after a blank line", async () => {
        const { response, email } = await postInvitation({ email: "probe3@probe.test" });
        assert.strictEqual(response.statusCode, 201, "status code");
        const text = normalised((await readOnlyEmailTo(email)).Text).trimEnd();
        assert.strictEqual(text, "You have been invited to join the team.\n\nThis invitation expires in 7 days.");
    });
});
