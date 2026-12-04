// Started from a Skyramp contract draft for POST /api/invitations, then extended to read the caught email from Mailpit.
import { test, expect, SkyrampClient, getBaseUrl, getResponseValue, uniqueSuffix } from "@skyramp/skyramp";
import assert from "assert";

// URL for test requests
const URL = getBaseUrl("SKYRAMP_TEST_SERVICE_URL_API", "http://localhost:3000");
const MAILPIT = getBaseUrl("SKYRAMP_TEST_SERVICE_URL_MAILPIT", "http://localhost:8025");

type MailAddress = { Name: string; Address: string };
type MailMessage = { ID: string; From: MailAddress; To: MailAddress[]; Subject: string; Text: string };

// Message IDs this file caught, deleted from Mailpit when the file ends.
// (The team API takes no auth, so requests carry no Authorization header.)
const caughtIds: string[] = [];

async function postInvitation(body: Record<string, unknown>) {
    const client = new SkyrampClient();
    const response = await client.sendRequest({
        url: URL,
        path: "/api/invitations",
        method: "POST",
        body: JSON.stringify(body),
        headers: { "Content-Type": "application/json" },
    });
    return { status: response.statusCode as number, body: JSON.parse(response.responseBody as string), response };
}

async function searchMessages(query: string): Promise<{ ID: string }[]> {
    const res = await fetch(MAILPIT + "/api/v1/search?query=" + encodeURIComponent(query));
    assert.strictEqual(res.status, 200, "Mailpit search answers");
    return ((await res.json()) as { messages: { ID: string }[] }).messages;
}

async function messagesTo(address: string): Promise<MailMessage[]> {
    const found = await searchMessages('to:"' + address + '"');
    const messages: MailMessage[] = [];
    for (const { ID } of found) {
        const res = await fetch(MAILPIT + "/api/v1/message/" + ID);
        assert.strictEqual(res.status, 200, "Mailpit message answers");
        const message = (await res.json()) as MailMessage;
        // Search matches substrings; keep only the messages sent to exactly this address.
        if (message.To.some((to) => to.Address === address)) messages.push(message);
    }
    caughtIds.push(...messages.map((m) => m.ID));
    return messages;
}

// The API answers only after the SMTP send completes, so the message is normally caught already; poll briefly anyway.
async function onlyMessageTo(address: string): Promise<MailMessage> {
    let messages: MailMessage[] = [];
    await expect.poll(async () => (messages = await messagesTo(address)).length, { timeout: 5000 }).toBeGreaterThan(0);
    assert.strictEqual(messages.length, 1, "exactly one message reaches " + address);
    return messages[0];
}

const lf = (text: string) => text.replace(/\r\n/g, "\n");

test.afterAll(async () => {
    if (caughtIds.length === 0) return;
    await fetch(MAILPIT + "/api/v1/messages", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ IDs: [...new Set(caughtIds)] }),
    });
});

test("subject names the inviter when invitedBy is given", async () => {
    const email = uniqueSuffix("r1a@team.test");
    const { status, body } = await postInvitation({ email, invitedBy: "Sam" });
    assert.strictEqual(status, 201, "status code");
    assert.strictEqual(body.emailed, true);
    const message = await onlyMessageTo(email);
    assert.strictEqual(message.Subject, "Sam invited you to the team");
});

test("body opens by naming the inviter when invitedBy is given", async () => {
    const email = uniqueSuffix("r1b@team.test");
    const { status } = await postInvitation({ email, invitedBy: "Sam" });
    assert.strictEqual(status, 201, "status code");
    const text = lf((await onlyMessageTo(email)).Text);
    assert.ok(text.startsWith("Sam invited you to join the team."), "text opens with the inviter: " + JSON.stringify(text));
    assert.ok(!text.includes("You have been invited to join the team."), "generic opening is gone: " + JSON.stringify(text));
});

test("every invitation email says it expires in 7 days, with and without an inviter", async () => {
    const withInviter = uniqueSuffix("r1c-sam@team.test");
    const withoutInviter = uniqueSuffix("r1c-none@team.test");
    assert.strictEqual((await postInvitation({ email: withInviter, invitedBy: "Sam" })).status, 201);
    assert.strictEqual((await postInvitation({ email: withoutInviter })).status, 201);
    const samText = lf((await onlyMessageTo(withInviter)).Text);
    const genericText = lf((await onlyMessageTo(withoutInviter)).Text);
    assert.ok(
        samText.startsWith("Sam invited you to join the team.\n\nThis invitation expires in 7 days."),
        "expiry paragraph follows the opening: " + JSON.stringify(samText),
    );
    assert.ok(
        genericText.startsWith("You have been invited to join the team.\n\nThis invitation expires in 7 days."),
        "expiry paragraph follows the opening: " + JSON.stringify(genericText),
    );
});

// Sends an invitation without an inviter (field left out when inviter is undefined) and checks the generic email.
async function expectGenericInvitation(label: string, inviter: null | "" | undefined) {
    const email = uniqueSuffix(`r1d-${label}@team.test`);
    const request: Record<string, unknown> = { email };
    if (inviter !== undefined) request.invitedBy = inviter;
    const { status, body } = await postInvitation(request);
    assert.strictEqual(status, 201, "status code");
    assert.strictEqual(body.emailed, true);
    assert.strictEqual(body.invited_by, null);
    const message = await onlyMessageTo(email);
    assert.strictEqual(message.Subject, "You are invited to the team");
    const text = lf(message.Text);
    assert.ok(text.startsWith("You have been invited to join the team."), "generic opening: " + JSON.stringify(text));
}

test("without an inviter (missing) the email keeps the generic wording", async () => {
    await expectGenericInvitation("missing", undefined);
});

test("without an inviter (null) the email keeps the generic wording", async () => {
    await expectGenericInvitation("null", null);
});

test("without an inviter (empty) the email keeps the generic wording", async () => {
    await expectGenericInvitation("empty", "");
});

test("email goes to the invited address from the team sender and the response is unchanged", async () => {
    const email = uniqueSuffix("r1e@team.test");
    const { status, body, response } = await postInvitation({ email, invitedBy: "Sam" });
    assert.strictEqual(status, 201, "status code");
    assert.deepStrictEqual(Object.keys(body).sort(), ["email", "emailed", "id", "invited_by"]);
    assert.strictEqual(typeof getResponseValue(response, "id"), "number");
    assert.strictEqual(body.email, email);
    assert.strictEqual(body.invited_by, "Sam");
    assert.strictEqual(body.emailed, true);
    const message = await onlyMessageTo(email);
    assert.deepStrictEqual(message.From, { Name: "Team", Address: "invites@team.test" });
    assert.deepStrictEqual(
        message.To.map((to) => to.Address),
        [email],
    );
});

test("inviter with spaces and non-ASCII letters is named in the email as stored", async () => {
    const email = uniqueSuffix("r1f@team.test");
    const { status, body } = await postInvitation({ email, invitedBy: "Zoë Ann" });
    assert.strictEqual(status, 201, "status code");
    assert.strictEqual(body.invited_by, "Zoë Ann");
    assert.strictEqual((await onlyMessageTo(email)).Subject, "Zoë Ann invited you to the team");
});

test("invalid or missing email is refused and no invitation email is sent", async () => {
    const invalid = await postInvitation({ email: "not-an-email", invitedBy: "Sam" });
    assert.strictEqual(invalid.status, 400, "status code");
    assert.deepStrictEqual(invalid.body, { error: "a valid email is required" });
    assert.deepStrictEqual(await messagesTo("not-an-email"), []);

    // A run-unique inviter makes any email this request sent findable by its subject.
    const inviter = uniqueSuffix("Sam-r2a");
    const missing = await postInvitation({ invitedBy: inviter });
    assert.strictEqual(missing.status, 400, "status code");
    assert.deepStrictEqual(missing.body, { error: "a valid email is required" });
    assert.deepStrictEqual(await searchMessages('subject:"' + inviter + '"'), []);
});

test("an object inviter is refused or named in the email as it is returned", async () => {
    const email = uniqueSuffix("f1@team.test");
    const { status, body } = await postInvitation({ email, invitedBy: { name: "Sam" } });
    if (status === 400) {
        assert.deepStrictEqual(await messagesTo(email), [], "a refused invitation sends no email");
        return;
    }
    assert.strictEqual(status, 201, "status code is 400 or 201");
    const message = await onlyMessageTo(email);
    assert.ok(!message.Subject.includes("[object Object]"), "subject: " + message.Subject);
    assert.ok(!message.Text.includes("[object Object]"), "text: " + message.Text);
    assert.strictEqual(message.Subject, String(body.invited_by) + " invited you to the team");
});

test("an empty-array inviter is refused or the email still names someone", async () => {
    const email = uniqueSuffix("f1b@team.test");
    const { status, body } = await postInvitation({ email, invitedBy: [] });
    if (status === 400) {
        assert.deepStrictEqual(await messagesTo(email), [], "a refused invitation sends no email");
        return;
    }
    assert.strictEqual(status, 201, "status code is 400 or 201");
    const message = await onlyMessageTo(email);
    assert.notStrictEqual(message.Subject.trim(), "invited you to the team", "subject names nobody");
    const expected = body.invited_by ? String(body.invited_by) + " invited you to the team" : "You are invited to the team";
    assert.strictEqual(message.Subject, expected);
});
