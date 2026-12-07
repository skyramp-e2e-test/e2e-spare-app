// Invitation email: POST /api/invitations saves the invitation and emails the invitee.
// The email is read back from Mailpit, where the app's SMTP delivers it.
// Started from a Skyramp contract draft for POST /api/invitations.
import { test, expect } from "@playwright/test";
import { SkyrampClient, getBaseUrl, uniqueSuffix } from "@skyramp/skyramp";

const URL = getBaseUrl("SKYRAMP_TEST_SERVICE_URL_API", "http://localhost:3000");
const MAILPIT = process.env.SKYRAMP_TEST_SERVICE_URL_MAILPIT || "http://localhost:8025";

const GENERIC_SUBJECT = "You are invited to the team";
const GENERIC_OPENING = "You have been invited to join the team.";
const EXPIRY_LINE = "This invitation expires in 7 days.";

type Invited = { status: number; body: any; email: string };
type MailSummary = { ID: string; Subject: string; From: { Name: string; Address: string } };

// Every address a test invites, so its Mailpit messages are removed when the test ends.
const sentTo: string[] = [];

async function invite(base: string, extra: Record<string, unknown>, email?: string): Promise<Invited> {
    const client = new SkyrampClient();
    // The API takes no authentication.
    const headers: Record<string, string> = {};
    const address = email ?? uniqueSuffix(base);
    sentTo.push(address);
    const invitationsPostResponse = await client.sendRequest({
        url: URL,
        path: "/api/invitations",
        method: "POST",
        body: JSON.stringify({ email: base, ...extra }),
        headers: headers,
        dataOverride: { email: address },
    });
    const text = invitationsPostResponse.responseBody;
    return { status: invitationsPostResponse.statusCode, body: text ? JSON.parse(text) : null, email: address };
}

async function messagesTo(address: string): Promise<MailSummary[]> {
    const res = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${address}"`)}&limit=50`);
    expect(res.status).toBe(200);
    const data = await res.json();
    // Search matches parts of addresses: keep only messages to exactly this one.
    return data.messages.filter((m: any) => m.To.some((t: any) => t.Address === address));
}

// Waits (up to ~10s) until Mailpit holds at least `count` messages to the address.
async function waitForMail(address: string, count = 1): Promise<MailSummary[]> {
    let found: MailSummary[] = [];
    await expect
        .poll(async () => (found = await messagesTo(address)).length, { timeout: 10_000, message: `email to ${address}` })
        .toBeGreaterThanOrEqual(count);
    return found;
}

async function readMessage(id: string): Promise<{ Subject: string; Text: string }> {
    const res = await fetch(`${MAILPIT}/api/v1/message/${id}`);
    expect(res.status).toBe(200);
    const msg = await res.json();
    // Mailpit keeps the message's own CRLF line endings; compare text with LF.
    return { Subject: msg.Subject, Text: msg.Text.replace(/\r\n/g, "\n") };
}

async function onlyMailTo(address: string) {
    const [summary] = await waitForMail(address);
    return readMessage(summary.ID);
}

test.afterEach(async () => {
    for (const address of sentTo.splice(0)) {
        const ids = (await messagesTo(address)).map((m) => m.ID);
        if (ids.length) {
            await fetch(`${MAILPIT}/api/v1/messages`, {
                method: "DELETE",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ IDs: ids }),
            });
        }
    }
});

test.describe("POST /api/invitations email", () => {
    test("answers 201 with the saved invitation and emailed true", async () => {
        const r = await invite("invite-email-saved@example.test", { invitedBy: "Sam" });
        expect(r.status).toBe(201);
        expect(typeof r.body.id).toBe("number");
        expect(r.body.email).toBe(r.email);
        expect(r.body.invited_by).toBe("Sam");
        expect(r.body.emailed).toBe(true);
    });

    test("email subject names the inviter", async () => {
        const r = await invite("invite-email-subject@example.test", { invitedBy: "Sam" });
        expect(r.status).toBe(201);
        expect(r.body.emailed).toBe(true);
        const msg = await onlyMailTo(r.email);
        expect(msg.Subject).toBe("Sam invited you to the team");
    });

    test("email body opens by naming the inviter", async () => {
        const r = await invite("invite-email-body@example.test", { invitedBy: "Sam" });
        expect(r.status).toBe(201);
        const msg = await onlyMailTo(r.email);
        expect(msg.Text.startsWith("Sam invited you to join the team.")).toBe(true);
        expect(msg.Text).not.toContain("You have been invited");
    });

    test("email with an inviter says the invitation expires in 7 days", async () => {
        const r = await invite("invite-email-expiry@example.test", { invitedBy: "Sam" });
        expect(r.status).toBe(201);
        const msg = await onlyMailTo(r.email);
        expect(msg.Text).toContain("Sam invited you to join the team.\n\n" + EXPIRY_LINE);
    });

    test("email without an inviter keeps the generic subject and opening line", async () => {
        const r = await invite("invite-email-generic@example.test", {});
        expect(r.status).toBe(201);
        expect(r.body.emailed).toBe(true);
        expect(r.body.invited_by).toBeNull();
        const msg = await onlyMailTo(r.email);
        expect(msg.Subject).toBe(GENERIC_SUBJECT);
        expect(msg.Text.startsWith(GENERIC_OPENING)).toBe(true);
    });

    test("email without an inviter says the invitation expires in 7 days", async () => {
        const r = await invite("invite-email-generic-expiry@example.test", {});
        expect(r.status).toBe(201);
        const msg = await onlyMailTo(r.email);
        expect(msg.Text).toContain(GENERIC_OPENING + "\n\n" + EXPIRY_LINE);
    });

    test("an empty inviter gets the generic email", async () => {
        const r = await invite("invite-email-empty@example.test", { invitedBy: "" });
        expect(r.status).toBe(201);
        expect(r.body.emailed).toBe(true);
        expect(r.body.invited_by).toBeNull();
        const msg = await onlyMailTo(r.email);
        expect(msg.Subject).toBe(GENERIC_SUBJECT);
        expect(msg.Text.startsWith(GENERIC_OPENING)).toBe(true);
    });

    async function expectInviterNamedAsStored(base: string, name: string) {
        const r = await invite(base, { invitedBy: name });
        expect(r.status).toBe(201);
        expect(r.body.invited_by).toBe(name);
        const msg = await onlyMailTo(r.email);
        expect(msg.Subject).toBe(`${name} invited you to the team`);
        expect(msg.Text.startsWith(`${name} invited you to join the team.`)).toBe(true);
    }

    test("an accented inviter name appears in the subject as stored", async () => {
        await expectInviterNamedAsStored("invite-email-intl@example.test", "Zoë O’Brien");
    });

    test("a Chinese inviter name appears in the subject as stored", async () => {
        await expectInviterNamedAsStored("invite-email-intl-zh@example.test", "李雷");
    });

    // A blank inviter is either refused (400, nothing emailed) or treated as no inviter.
    async function expectBlankInviterHandled(base: string, invitedBy: string) {
        const r = await invite(base, { invitedBy });
        if (r.status === 400) {
            expect(await messagesTo(r.email)).toHaveLength(0);
            return;
        }
        expect(r.status).toBe(201);
        const msg = await onlyMailTo(r.email);
        expect(msg.Subject).not.toBe("invited you to the team");
        expect(msg.Text).not.toMatch(/^\s+invited you/);
        expect(msg.Subject).toBe(GENERIC_SUBJECT);
        expect(msg.Text.startsWith(GENERIC_OPENING)).toBe(true);
    }

    test("a whitespace-only inviter does not produce a nameless email", async () => {
        await expectBlankInviterHandled("invite-email-blank@example.test", "   ");
    });

    test("a tab-only inviter does not produce a nameless email", async () => {
        await expectBlankInviterHandled("invite-email-tab@example.test", "\t");
    });

    // A non-string inviter is either refused (400, nothing emailed) or named in the email as it is stored.
    async function expectInviterMatchesStored(base: string, invitedBy: unknown) {
        const r = await invite(base, { invitedBy });
        if (r.status === 400) {
            expect(r.body.error).toMatch(/invitedBy/);
            expect(await messagesTo(r.email)).toHaveLength(0);
            return;
        }
        expect(r.status).toBe(201);
        const msg = await onlyMailTo(r.email);
        expect(msg.Subject).not.toContain("[object Object]");
        expect(msg.Subject).toBe(`${r.body.invited_by} invited you to the team`);
    }

    test("an object inviter is refused or named in the email as stored", async () => {
        await expectInviterMatchesStored("invite-email-object@example.test", { a: 1 });
    });

    test("an array inviter is refused or named in the email as stored", async () => {
        await expectInviterMatchesStored("invite-email-array@example.test", ["x", "y"]);
    });
});
