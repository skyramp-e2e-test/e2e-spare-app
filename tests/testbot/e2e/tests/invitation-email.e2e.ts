// Contract tests for POST /api/invitations and the invitation email it sends (caught by Mailpit).
// Started from a Skyramp contract draft (Skyramp v1.3.56) for POST /api/invitations.
import { test, expect, SkyrampClient, checkSchema, getBaseUrl, uniqueSuffix } from "@skyramp/skyramp";

// URL for test requests
const URL = getBaseUrl("SKYRAMP_TEST_SERVICE_URL_API", "http://localhost:3000");
const MAILPIT_URL = getBaseUrl("SKYRAMP_TEST_SERVICE_URL_MAILPIT", "http://localhost:8025");

// Every address these tests invite starts with this, so their emails can be found (and removed) together.
const ADDRESS_BASE = "invitation-email@b.test";

const EXPIRY_LINE = "This invitation expires in 7 days.";

type Invitation = { statusCode: number; body: any; email: string };
type CaughtEmail = { Subject: string; Text: string; From: { Address: string }; To: { Address: string }[] };

// Sends POST /api/invitations with the given body; the email is made unique to the run.
async function sendInvitation(body: Record<string, unknown>): Promise<Invitation> {
    // Invocation of Skyramp Client
    const client = new SkyrampClient();
    // The team API takes no authentication header
    const headers: Record<string, string> = {};
    const email = uniqueSuffix(ADDRESS_BASE);

    // Execute Request
    const invitationsPostResponse = await client.sendRequest({
        url: URL,
        path: "/api/invitations",
        method: "POST",
        body: JSON.stringify({ email: ADDRESS_BASE, ...body }),
        headers: headers,
        dataOverride: { email },
    });
    let parsed: any = null;
    try {
        parsed = JSON.parse(invitationsPostResponse.responseBody);
    } catch {
        parsed = invitationsPostResponse.responseBody;
    }
    return { statusCode: invitationsPostResponse.statusCode, body: parsed, email };
}

async function searchMailpit(address: string): Promise<{ messages: { ID: string }[]; messages_count: number }> {
    const res = await fetch(`${MAILPIT_URL}/api/v1/search?query=${encodeURIComponent(`to:"${address}"`)}`);
    expect(res.status).toBe(200);
    return res.json();
}

// Waits until Mailpit has caught an email for the address, and reads it.
async function caughtEmail(address: string): Promise<CaughtEmail> {
    await expect
        .poll(async () => (await searchMailpit(address)).messages.length, { timeout: 5000, message: `email to ${address}` })
        .toBeGreaterThan(0);
    const { messages } = await searchMailpit(address);
    const res = await fetch(`${MAILPIT_URL}/api/v1/message/${messages[0].ID}`);
    expect(res.status).toBe(200);
    const message = await res.json();
    return { ...message, Text: String(message.Text).replace(/\r\n/g, "\n") };
}

// Either refused with 400 and no email, or the email names the inviter as the saved invited_by.
async function expectInviterNamedAsSaved(inviter: unknown): Promise<void> {
    const invitation = await sendInvitation({ invitedBy: inviter });
    if (invitation.statusCode === 400) {
        expect((await searchMailpit(invitation.email)).messages_count).toBe(0);
        return;
    }
    expect(invitation.statusCode).toBe(201);
    const email = await caughtEmail(invitation.email);
    expect(email.Subject).not.toContain("[object Object]");
    expect(email.Subject).toBe(invitation.body.invited_by + " invited you to the team");
}

// Expected Response Body
const expectedInvitationsPostResponseBody = `{
    "email": "invitation-email@b.test",
    "emailed": true,
    "id": 1,
    "invited_by": "Sam"
}`;

test.describe("invitation email", () => {
    test("names the inviter in the email subject", async () => {
        const invitation = await sendInvitation({ invitedBy: "Sam" });
        expect(invitation.statusCode).toBe(201);
        expect(invitation.body.emailed).toBe(true);
        const email = await caughtEmail(invitation.email);
        expect(email.Subject).toBe("Sam invited you to the team");
    });

    test("names the inviter in the email body", async () => {
        const invitation = await sendInvitation({ invitedBy: "Sam" });
        expect(invitation.statusCode).toBe(201);
        const email = await caughtEmail(invitation.email);
        expect(email.Text.startsWith("Sam invited you to join the team.")).toBe(true);
    });

    for (const [label, body] of [
        ["missing", {}],
        ["an empty string", { invitedBy: "" }],
        ["null", { invitedBy: null }],
    ] as const) {
        test(`keeps the generic wording when the inviter is ${label}`, async () => {
            const invitation = await sendInvitation(body);
            expect(invitation.statusCode).toBe(201);
            expect(invitation.body.invited_by).toBeNull();
            expect(invitation.body.emailed).toBe(true);
            const email = await caughtEmail(invitation.email);
            expect(email.Subject).toBe("You are invited to the team");
            expect(email.Text.startsWith("You have been invited to join the team.")).toBe(true);
        });
    }

    test("names the inviter exactly as saved on the invitation", async () => {
        const inviter = "Zoë O'Neil";
        const invitation = await sendInvitation({ invitedBy: inviter });
        expect(invitation.statusCode).toBe(201);
        expect(invitation.body.invited_by).toBe(inviter);
        const email = await caughtEmail(invitation.email);
        expect(email.Subject).toBe("Zoë O'Neil invited you to the team");
        expect(email.Text.startsWith("Zoë O'Neil invited you to join the team.")).toBe(true);
    });

    test("tells the recipient the invitation expires in 7 days, after the inviter sentence", async () => {
        const invitation = await sendInvitation({ invitedBy: "Sam" });
        expect(invitation.statusCode).toBe(201);
        const email = await caughtEmail(invitation.email);
        expect(email.Text.replace(/\n$/, "")).toBe(`Sam invited you to join the team.\n\n${EXPIRY_LINE}`);
    });

    test("tells the recipient the invitation expires in 7 days without an inviter", async () => {
        const invitation = await sendInvitation({});
        expect(invitation.statusCode).toBe(201);
        const email = await caughtEmail(invitation.email);
        expect(email.Text.replace(/\n$/, "")).toBe(`You have been invited to join the team.\n\n${EXPIRY_LINE}`);
    });

    test("still saves the invitation, answers 201 and sends one email from the team address", async () => {
        const invitation = await sendInvitation({ invitedBy: "Sam" });
        // Generated Assertions
        expect(invitation.statusCode).toBe(201);
        expect(checkSchema({ responseBody: JSON.stringify(invitation.body) } as any, expectedInvitationsPostResponseBody)).toBe(true);
        expect(typeof invitation.body.id).toBe("number");
        expect(invitation.body.email).toBe(invitation.email);
        expect(invitation.body.invited_by).toBe("Sam");
        expect(invitation.body.emailed).toBe(true);

        const email = await caughtEmail(invitation.email);
        const { messages_count } = await searchMailpit(invitation.email);
        expect(messages_count).toBe(1);
        expect(email.To.map((to) => to.Address)).toEqual([invitation.email]);
        expect(email.From.Address).toBe("invites@team.test");
    });

    test("uses the generic wording when the inviter is only whitespace", async () => {
        const invitation = await sendInvitation({ invitedBy: "   " });
        if (invitation.statusCode !== 400) {
            expect(invitation.statusCode).toBe(201);
            const email = await caughtEmail(invitation.email);
            expect(email.Subject.trim().startsWith("invited you")).toBe(false);
            expect(email.Subject).toBe("You are invited to the team");
            expect(email.Text.startsWith("You have been invited to join the team.")).toBe(true);
        }
    });

    test("names an inviter given as an object the way the invitation saves it", async () => {
        await expectInviterNamedAsSaved({ name: "Sam" });
    });

    test("names an inviter given as an array the way the invitation saves it", async () => {
        await expectInviterNamedAsSaved(["A", "B"]);
    });
});
