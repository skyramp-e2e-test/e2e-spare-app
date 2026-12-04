// Invitation email: POST /api/invitations saves the invitation and sends its email, read back from Mailpit.
// Started from a Skyramp contract draft for POST /api/invitations.

// Import of required libraries
import { test, SkyrampClient, checkSchema, getBaseUrl, getResponseValue, uniqueSuffix } from "@skyramp/skyramp";
import { expect } from "@playwright/test";
import assert from "assert";

// URL for test requests
const URL = getBaseUrl("SKYRAMP_TEST_SERVICE_URL_API", "http://localhost:3000");
const MAILPIT = getBaseUrl("SKYRAMP_TEST_SERVICE_URL_MAILPIT", "http://localhost:8025");

type MailAddress = { Name: string; Address: string };
type MailMessage = {
    ID: string;
    From: MailAddress;
    To: MailAddress[];
    Cc: MailAddress[] | null;
    Bcc: MailAddress[] | null;
    Subject: string;
    Text: string;
};

// Recipients this test made, so their emails are removed from Mailpit when it ends
const recipients: string[] = [];

async function mailpitSearch(query: string): Promise<{ ID: string }[]> {
    const res = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(query)}`);
    assert.strictEqual(res.status, 200, "Mailpit search status");
    const body = await res.json();
    return body.messages || [];
}

async function messagesTo(address: string): Promise<{ ID: string }[]> {
    return mailpitSearch(`to:"${address}"`);
}

// Waits until exactly one email to the address has arrived and returns it in full
async function readOnlyEmailTo(address: string): Promise<MailMessage> {
    await expect.poll(async () => (await messagesTo(address)).length, { timeout: 5000 }).toBe(1);
    const [summary] = await messagesTo(address);
    const res = await fetch(`${MAILPIT}/api/v1/message/${summary.ID}`);
    assert.strictEqual(res.status, 200, "Mailpit message status");
    return (await res.json()) as MailMessage;
}

function normalisedText(message: MailMessage): string {
    return message.Text.replace(/\r\n/g, "\n").replace(/\s+$/, "");
}

async function postInvitation(body: Record<string, unknown>) {
    // Invocation of Skyramp Client
    const client = new SkyrampClient();
    // The API takes no authentication
    const headers: Record<string, string> = {};
    if (typeof body.email === "string") recipients.push(body.email);

    // Execute Request
    return client.sendRequest({
        url: URL,
        path: "/api/invitations",
        method: "POST",
        body: JSON.stringify(body),
        headers: headers,
    });
}

test.afterEach(async () => {
    // The API has no route to delete an invitation; the emails it sent are removed from Mailpit
    for (const address of recipients.splice(0)) {
        await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${address}"`)}`, { method: "DELETE" });
    }
});

test("invitation with an inviter answers 201 and sends one email from the team address", async () => {
    const email = uniqueSuffix("r3a@example.test");
    const invitationsPostResponse = await postInvitation({ email, invitedBy: "Sam" });

    // Expected Response Body
    const expectedInvitationsPostResponseBody = `{
        "email": "r3a@example.test",
        "emailed": true,
        "id": 1,
        "invited_by": "Sam"
    }`;
    assert.strictEqual(invitationsPostResponse.statusCode, 201, "status code");
    assert.ok(checkSchema(invitationsPostResponse, expectedInvitationsPostResponseBody), "schema should match");
    assert.strictEqual(typeof getResponseValue(invitationsPostResponse, "id"), "number");
    assert.strictEqual(getResponseValue(invitationsPostResponse, "email"), email);
    assert.strictEqual(getResponseValue(invitationsPostResponse, "invited_by"), "Sam");
    assert.strictEqual(getResponseValue(invitationsPostResponse, "emailed"), true);

    const message = await readOnlyEmailTo(email);
    assert.strictEqual((await messagesTo(email)).length, 1, "exactly one email to the invited address");
    assert.strictEqual(message.From.Address, "invites@team.test");
    assert.strictEqual(message.From.Name, "Team");
    assert.deepStrictEqual(message.To.map((to) => to.Address), [email]);
});

test("invitation email subject names the inviter", async () => {
    const email = uniqueSuffix("r1a@example.test");
    const response = await postInvitation({ email, invitedBy: "Sam" });
    assert.strictEqual(response.statusCode, 201, "status code");
    assert.strictEqual(getResponseValue(response, "emailed"), true);

    const message = await readOnlyEmailTo(email);
    assert.strictEqual(message.Subject, "Sam invited you to the team");
    assert.notStrictEqual(message.Subject, "You are invited to the team");
});

test("invitation email text names the inviter", async () => {
    const email = uniqueSuffix("r1b@example.test");
    const response = await postInvitation({ email, invitedBy: "Sam" });
    assert.strictEqual(response.statusCode, 201, "status code");

    const text = normalisedText(await readOnlyEmailTo(email));
    assert.ok(text.startsWith("Sam invited you to join the team."), `text starts with the inviter: ${JSON.stringify(text)}`);
    assert.ok(!text.includes("You have been invited to join the team."), "generic sentence is gone");
});

const noInviter: { label: string; extra: Record<string, unknown> }[] = [
    { label: "missing", extra: {} },
    { label: "an empty string", extra: { invitedBy: "" } },
    { label: "null", extra: { invitedBy: null } },
];
for (const { label, extra } of noInviter) {
    test(`invitation email keeps the generic wording when the inviter is ${label}`, async () => {
        const email = uniqueSuffix("r1c@example.test");
        const response = await postInvitation({ email, ...extra });
        assert.strictEqual(response.statusCode, 201, "status code");
        assert.strictEqual(getResponseValue(response, "invited_by"), null);
        assert.strictEqual(getResponseValue(response, "emailed"), true);

        const message = await readOnlyEmailTo(email);
        assert.strictEqual(message.Subject, "You are invited to the team");
        const text = normalisedText(message);
        assert.ok(text.startsWith("You have been invited to join the team."), `generic text: ${JSON.stringify(text)}`);
    });
}

test("inviter named in the email is the inviter the invitation stores", async () => {
    const email = uniqueSuffix("r1d@example.test");
    const response = await postInvitation({ email, invitedBy: "Zoë van Dijk" });
    assert.strictEqual(response.statusCode, 201, "status code");
    assert.strictEqual(getResponseValue(response, "invited_by"), "Zoë van Dijk");

    const message = await readOnlyEmailTo(email);
    assert.strictEqual(message.Subject, "Zoë van Dijk invited you to the team");
    assert.ok(normalisedText(message).startsWith("Zoë van Dijk invited you to join the team."));
});

test("inviter with line breaks adds no header or recipient to the email", async () => {
    const email = uniqueSuffix("r1e@example.test");
    const injected = uniqueSuffix("injected@example.test");
    const response = await postInvitation({ email, invitedBy: `Sam\r\nBcc: ${injected}` });
    recipients.push(injected);
    assert.strictEqual(response.statusCode, 201, "status code");

    const message = await readOnlyEmailTo(email);
    assert.strictEqual((await messagesTo(injected)).length, 0, "no email to the injected address");
    assert.deepStrictEqual(message.To.map((to) => to.Address), [email]);
    assert.deepStrictEqual(message.Cc || [], []);
    assert.deepStrictEqual(message.Bcc || [], []);
    assert.ok(!/[\r\n]/.test(message.Subject), `subject is one line: ${JSON.stringify(message.Subject)}`);

    const headersRes = await fetch(`${MAILPIT}/api/v1/message/${message.ID}/headers`);
    assert.strictEqual(headersRes.status, 200, "Mailpit headers status");
    const headers: Record<string, string[]> = await headersRes.json();
    const bcc = Object.entries(headers).filter(([name]) => name.toLowerCase() === "bcc");
    assert.deepStrictEqual(bcc, [], "no Bcc header");
    assert.ok(!JSON.stringify(Object.entries(headers).filter(([name]) => name !== "Subject")).includes(injected), "injected address in no header");
});

test("invitation email with an inviter states the 7-day expiry after the invitation", async () => {
    const email = uniqueSuffix("r2a@example.test");
    const response = await postInvitation({ email, invitedBy: "Sam" });
    assert.strictEqual(response.statusCode, 201, "status code");

    const text = normalisedText(await readOnlyEmailTo(email));
    assert.ok(text.includes("Sam invited you to join the team.\n\nThis invitation expires in 7 days."), JSON.stringify(text));
});

test("invitation email without an inviter states the 7-day expiry", async () => {
    const email = uniqueSuffix("r2b@example.test");
    const response = await postInvitation({ email });
    assert.strictEqual(response.statusCode, 201, "status code");

    const text = normalisedText(await readOnlyEmailTo(email));
    const invited = text.indexOf("You have been invited to join the team.");
    const expiry = text.indexOf("This invitation expires in 7 days.");
    assert.ok(invited === 0, JSON.stringify(text));
    assert.ok(expiry > invited, `expiry follows the invitation: ${JSON.stringify(text)}`);
});

test("invitation email with an inviter reads in full as the inviter and the expiry", async () => {
    const email = uniqueSuffix("full@example.test");
    const response = await postInvitation({ email, invitedBy: "Alex" });
    assert.strictEqual(response.statusCode, 201, "status code");

    const message = await readOnlyEmailTo(email);
    assert.strictEqual(message.Subject, "Alex invited you to the team");
    assert.strictEqual(normalisedText(message), "Alex invited you to join the team.\n\nThis invitation expires in 7 days.");
});

test("object inviter is refused or named in the email as the invitation stores it", async () => {
    const email = uniqueSuffix("f1@example.test");
    const response = await postInvitation({ email, invitedBy: { name: "Sam" } });
    if (response.statusCode === 400) {
        assert.strictEqual((await messagesTo(email)).length, 0, "no email for the refused invitation");
        return;
    }
    assert.strictEqual(response.statusCode, 201, "status code is 400 or 201");
    const invitedBy = getResponseValue(response, "invited_by");
    const message = await readOnlyEmailTo(email);
    assert.ok(!message.Subject.includes("[object Object]"), `subject: ${JSON.stringify(message.Subject)}`);
    assert.ok(!message.Text.includes("[object Object]"), `text: ${JSON.stringify(message.Text)}`);
    assert.strictEqual(message.Subject, `${invitedBy} invited you to the team`);
});
