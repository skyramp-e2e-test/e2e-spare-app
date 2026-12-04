// Started from a Skyramp v1.3.56 contract draft of POST /api/invitations, then extended to read the
// invitation email back from Mailpit, the email catcher the app sends through.
//
// Each test invites its own run-unique address (prefix invite-email-e2e-) and deletes the emails it caused
// from Mailpit when it ends. The API has no route to delete an invitation, so the invitation rows stay.

import { test, expect, SkyrampClient, getBaseUrl, getResponseValue, uniqueSuffix } from "@skyramp/skyramp";
import assert from "assert";

// URLs for test requests
const URL = getBaseUrl("SKYRAMP_TEST_SERVICE_URL_API", "http://localhost:3000");
const MAILPIT_URL = getBaseUrl("SKYRAMP_TEST_SERVICE_URL_MAILPIT", "http://localhost:8025");

const RECIPIENT_PREFIX = "invite-email-e2e";
const EXPIRY_LINE = "This invitation expires in 7 days.";

type Address = { Name: string; Address: string };
type MailSummary = { ID: string; Subject: string; From: Address; To: Address[]; Cc: Address[]; Bcc: Address[] };
type Mail = MailSummary & { Text: string };

const client = new SkyrampClient();
// The team API takes no authentication.
const headers: Record<string, string> = {};

// Addresses the current test sent mail to (or tried to), cleared from Mailpit after it.
let sentTo: string[] = [];

function newRecipient(label: string): string {
    const recipient = uniqueSuffix(`${RECIPIENT_PREFIX}-${label}@team.test`);
    sentTo.push(recipient);
    return recipient;
}

async function postInvitation(body: Record<string, unknown>) {
    return client.sendRequest({
        url: URL,
        path: "/api/invitations",
        method: "POST",
        body: JSON.stringify(body),
        headers: { ...headers, "Content-Type": "application/json" },
    });
}

async function searchMail(recipient: string): Promise<MailSummary[]> {
    const response = await client.sendRequest({
        url: MAILPIT_URL,
        path: "/api/v1/search",
        method: "GET",
        queryParams: { query: `to:"${recipient}"` },
        headers: {},
    });
    assert.strictEqual(response.statusCode, 200, "Mailpit search status code");
    const result = JSON.parse(response.responseBody);
    // Mailpit's to: search matches parts of an address; keep only mail addressed to this exact recipient.
    return (result.messages as MailSummary[]).filter((m) =>
        [...m.To, ...m.Cc, ...m.Bcc].some((a) => a.Address === recipient),
    );
}

/** Waits until `count` emails have reached `recipient`, then returns them. */
async function waitForMail(recipient: string, count = 1): Promise<MailSummary[]> {
    let messages: MailSummary[] = [];
    await expect
        .poll(async () => (messages = await searchMail(recipient)).length, {
            message: `emails delivered to ${recipient}`,
            timeout: 10_000,
        })
        .toBe(count);
    return messages;
}

async function readMail(id: string): Promise<Mail> {
    const response = await client.sendRequest({
        url: MAILPIT_URL,
        path: "/api/v1/message/{ID}",
        method: "GET",
        pathParams: { ID: id },
        headers: {},
    });
    assert.strictEqual(response.statusCode, 200, "Mailpit message status code");
    return JSON.parse(response.responseBody) as Mail;
}

/** The plain-text body with CRLF normalised to LF and trailing line breaks trimmed. */
function bodyText(mail: Mail): string {
    return mail.Text.replace(/\r\n/g, "\n").replace(/\n+$/, "");
}

/** Sends one invitation, checks it was answered 201 with emailed:true, and returns the single email it caused. */
async function inviteAndReadMail(label: string, extra: Record<string, unknown>) {
    const recipient = newRecipient(label);
    const response = await postInvitation({ email: recipient, ...extra });
    assert.strictEqual(response.statusCode, 201, "status code");
    assert.strictEqual(getResponseValue(response, "emailed"), true, "emailed");
    const [summary] = await waitForMail(recipient);
    const mail = await readMail(summary.ID);
    return { recipient, response, mail, body: JSON.parse(response.responseBody) };
}

test.afterEach(async () => {
    const ids: string[] = [];
    for (const recipient of sentTo) {
        ids.push(...(await searchMail(recipient)).map((m) => m.ID));
    }
    sentTo = [];
    if (ids.length > 0) {
        await client.sendRequest({
            url: MAILPIT_URL,
            path: "/api/v1/messages",
            method: "DELETE",
            body: JSON.stringify({ IDs: ids }),
            headers: { "Content-Type": "application/json" },
        });
    }
});

test.describe("invitation email names the inviter", () => {
    test("subject names the inviter and the email goes only to the invited address", async () => {
        const recipient = newRecipient("r1a");
        const response = await postInvitation({ email: recipient, invitedBy: "Sam" });
        assert.strictEqual(response.statusCode, 201, "status code");
        assert.strictEqual(getResponseValue(response, "emailed"), true, "emailed");

        const messages = await waitForMail(recipient);
        expect(messages).toHaveLength(1);
        expect(messages[0].Subject).toBe("Sam invited you to the team");
        expect(messages[0].To.map((a) => a.Address)).toEqual([recipient]);
        expect(messages[0].From.Address).toBe("invites@team.test");
    });

    test("a different inviter name is used as sent", async () => {
        const { mail } = await inviteAndReadMail("r1c", { invitedBy: "Alex Kim" });
        expect(mail.Subject).toBe("Alex Kim invited you to the team");
        expect(bodyText(mail).startsWith("Alex Kim invited you to join the team.")).toBe(true);
    });

    test("two invitations to one address name each inviter in its own email", async () => {
        const recipient = newRecipient("two-inviters");
        for (const invitedBy of ["One", "Two"]) {
            const response = await postInvitation({ email: recipient, invitedBy });
            assert.strictEqual(response.statusCode, 201, "status code");
        }
        const messages = await waitForMail(recipient, 2);
        expect(messages.map((m) => m.Subject).sort()).toEqual([
            "One invited you to the team",
            "Two invited you to the team",
        ]);
    });

    test("email from Sam has the inviter subject, greeting and expiry paragraph", async () => {
        const { mail } = await inviteAndReadMail("sam", { invitedBy: "Sam" });
        expect(mail.Subject).toBe("Sam invited you to the team");
        const text = bodyText(mail);
        expect(text.startsWith("Sam invited you to join the team.")).toBe(true);
        expect(text).not.toContain("You have been invited");
        expect(text).toContain("Sam invited you to join the team.\n\n" + EXPIRY_LINE);
    });
});

test.describe("invitation email says when it expires", () => {
    test("generic email starts with the greeting, a blank line, then the expiry line", async () => {
        const { mail } = await inviteAndReadMail("generic-expiry", {});
        expect(bodyText(mail).startsWith("You have been invited to join the team.\n\n" + EXPIRY_LINE)).toBe(true);
    });
});

test.describe("invitation with no inviter keeps the generic wording", () => {
    test("missing invitedBy gives the generic subject and greeting", async () => {
        const { mail, body } = await inviteAndReadMail("r3a", {});
        expect(body.invited_by).toBeNull();
        expect(mail.Subject).toBe("You are invited to the team");
        const text = bodyText(mail);
        expect(text.startsWith("You have been invited to join the team.")).toBe(true);
        for (const value of [mail.Subject, text]) {
            expect(value).not.toContain("undefined");
            expect(value).not.toContain("null");
        }
    });

    test("empty invitedBy is treated as no inviter", async () => {
        const { mail, body } = await inviteAndReadMail("r3b", { invitedBy: "" });
        expect(body.invited_by).toBeNull();
        expect(mail.Subject).toBe("You are invited to the team");
        expect(mail.Subject.startsWith(" invited you")).toBe(false);
        expect(bodyText(mail).startsWith("You have been invited to join the team.")).toBe(true);
    });

    test("null invitedBy is treated as no inviter", async () => {
        const { mail, body } = await inviteAndReadMail("r3c", { invitedBy: null });
        expect(body.invited_by).toBeNull();
        expect(mail.Subject).toBe("You are invited to the team");
        expect(mail.Subject).not.toContain("null");
        expect(bodyText(mail)).not.toContain("null");
    });
});

test.describe("invitation API answer and recipients stay as they were", () => {
    // contract test for /api/invitations POST
    test("valid invitation is answered 201 with the stored record and emailed true", async () => {
        const recipient = newRecipient("r4a");
        // Request Body
        const invitationsPostRequestBody = `{
        "email": "r4a@team.test",
        "invitedBy": "Sam"
    }`;
        // Execute Request
        const invitationsPostResponse = await client.sendRequest({
            url: URL,
            path: "/api/invitations",
            method: "POST",
            body: invitationsPostRequestBody,
            headers: { ...headers, "Content-Type": "application/json" },
            dataOverride: { email: recipient },
        });

        assert.strictEqual(invitationsPostResponse.statusCode, 201, "status code");
        const body = JSON.parse(invitationsPostResponse.responseBody);
        expect(Object.keys(body).sort()).toEqual(["email", "emailed", "id", "invited_by"]);
        expect(typeof body.id).toBe("number");
        expect(body.email).toBe(recipient);
        expect(body.invited_by).toBe("Sam");
        expect(body.emailed).toBe(true);
    });
});
