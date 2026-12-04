// Invitation emails: who invited the recipient, when the invitation expires, and that the
// response, sender and recipient of an invitation stay as they were.
// Started from a Skyramp contract draft of POST /api/invitations; emails are read back from Mailpit.

import { test, SkyrampClient, checkSchema, getBaseUrl, getResponseValue, uniqueSuffix } from '@skyramp/skyramp';
import { expect } from '@playwright/test';
import assert from 'assert';

// URL for test requests
const URL = getBaseUrl("SKYRAMP_TEST_SERVICE_URL_API", "http://127.0.0.1:3000");
const MAILPIT = getBaseUrl("SKYRAMP_TEST_SERVICE_URL_MAILPIT", "http://127.0.0.1:8025");

// Every address this file sends to is on this domain, so its emails can be found and removed together.
const DOMAIN = "invite-email.probe.test";
const GENERIC_SUBJECT = "You are invited to the team";
const GENERIC_OPENING = "You have been invited to join the team.";
const EXPIRY = "This invitation expires in 7 days.";

type MailAddress = { Name: string; Address: string };
type MailSummary = { ID: string; Subject: string; From: MailAddress; To: MailAddress[]; Bcc: MailAddress[] };
type MailMessage = MailSummary & { Text: string };

const uniqueAddress = (label: string): string => uniqueSuffix(`${label}@${DOMAIN}`);

async function mailpitSearch(address: string): Promise<MailSummary[]> {
    const res = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${address}"`)}`);
    assert.strictEqual(res.status, 200, 'mailpit search status');
    return (await res.json()).messages;
}

/** Waits until exactly `count` emails have reached `address`, and returns them in full. */
async function receivedMail(address: string, count = 1): Promise<MailMessage[]> {
    await expect.poll(async () => (await mailpitSearch(address)).length, { timeout: 5000 }).toBe(count);
    const found = await mailpitSearch(address);
    return Promise.all(found.map(async (m) => (await fetch(`${MAILPIT}/api/v1/message/${m.ID}`)).json()));
}

/** Asserts that no email reaches `address` over the time a sent one takes to arrive. */
async function expectNoMail(address: string): Promise<void> {
    const deadline = Date.now() + 2000;
    while (Date.now() < deadline) {
        expect(await mailpitSearch(address), `emails to ${address}`).toEqual([]);
        await new Promise((r) => setTimeout(r, 250));
    }
}

const normalise = (text: string): string => text.replace(/\r\n/g, "\n");

async function invite(client: InstanceType<typeof SkyrampClient>, email: string, body: string) {
    // The API takes no authentication.
    const headers: Record<string, string> = {};
    // Execute Request
    return client.sendRequest({
        url: URL,
        path: "/api/invitations",
        method: "POST",
        body: body,
        headers: headers,
        dataOverride: { "email": email },
    });
}

const namedRequestBody = (email: string, invitedBy: unknown = "Sam") => JSON.stringify({ email, invitedBy });

// The invitations API has no delete route; remove this file's emails from Mailpit when each test ends.
test.afterEach(async () => {
    await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${DOMAIN}"`)}`, { method: "DELETE" });
});

test.describe('POST /api/invitations email', () => {
    test('responds 201 with the invitation as before', async () => {
        const client = new SkyrampClient();
        const email = uniqueAddress("inv-response");

        // Expected Response Body
        const expectedInvitationsPostResponseBody = `{
            "email": "inv-1@probe.test",
            "emailed": true,
            "id": 1,
            "invited_by": "Sam"
        }`;

        const invitationsPostResponse = await invite(client, email, namedRequestBody(email));

        assert.strictEqual(invitationsPostResponse.statusCode, 201, 'status code');
        assert.ok(checkSchema(invitationsPostResponse, expectedInvitationsPostResponseBody), 'schema should match');
        assert.ok(Number.isInteger(getResponseValue(invitationsPostResponse, "id")), 'id is an integer');
        assert.strictEqual(getResponseValue(invitationsPostResponse, "email"), email, 'email');
        assert.strictEqual(getResponseValue(invitationsPostResponse, "invited_by"), "Sam", 'invited_by');
        assert.strictEqual(getResponseValue(invitationsPostResponse, "emailed"), true, 'emailed');
    });

    test('names the inviter in the subject', async () => {
        const client = new SkyrampClient();
        const email = uniqueAddress("inv-named-subject");

        const response = await invite(client, email, namedRequestBody(email, "Sam"));
        assert.strictEqual(response.statusCode, 201, 'status code');

        const [message] = await receivedMail(email, 1);
        expect(message.Subject).toBe("Sam invited you to the team");
    });

    test('each invitation to the same address names its own inviter', async () => {
        const client = new SkyrampClient();
        const email = uniqueAddress("inv-repeat");

        const first = await invite(client, email, namedRequestBody(email, "Ana"));
        assert.strictEqual(first.statusCode, 201, 'first status code');
        await receivedMail(email, 1);
        const second = await invite(client, email, namedRequestBody(email, "Bo"));
        assert.strictEqual(second.statusCode, 201, 'second status code');

        const messages = await receivedMail(email, 2);
        expect(messages.map((m) => m.Subject).sort()).toEqual(["Ana invited you to the team", "Bo invited you to the team"]);
        const texts = messages.map((m) => normalise(m.Text).trimEnd()).sort();
        expect(texts).toEqual([
            `Ana invited you to join the team.\n\n${EXPIRY}`,
            `Bo invited you to join the team.\n\n${EXPIRY}`,
        ]);
    });

    test('names the inviter in the body instead of the generic sentence', async () => {
        const client = new SkyrampClient();
        const email = uniqueAddress("inv-named-body");

        const response = await invite(client, email, namedRequestBody(email, "Sam"));
        assert.strictEqual(response.statusCode, 201, 'status code');

        const [message] = await receivedMail(email, 1);
        const text = normalise(message.Text);
        expect(text.startsWith("Sam invited you to join the team.")).toBe(true);
        expect(text).not.toContain(GENERIC_OPENING);
    });

    for (const [shape, invitedBy] of [["omitted", undefined], ["an empty string", ""], ["null", null]] as const) {
        test(`keeps the generic subject and opening when invitedBy is ${shape}`, async () => {
            const client = new SkyrampClient();
            const email = uniqueAddress("inv-generic");
            const body = invitedBy === undefined ? JSON.stringify({ email }) : JSON.stringify({ email, invitedBy });

            const response = await invite(client, email, body);
            assert.strictEqual(response.statusCode, 201, 'status code');
            assert.strictEqual(getResponseValue(response, "invited_by"), null, 'invited_by');
            assert.strictEqual(getResponseValue(response, "emailed"), true, 'emailed');

            const [message] = await receivedMail(email, 1);
            expect(message.Subject).toBe(GENERIC_SUBJECT);
            expect(normalise(message.Text).startsWith(GENERIC_OPENING)).toBe(true);
        });
    }

    test('names an object inviter as the invitation stores it', async () => {
        const client = new SkyrampClient();
        const email = uniqueAddress("inv-object");

        const response = await invite(client, email, namedRequestBody(email, { a: 1 }));
        expect([201, 400]).toContain(response.statusCode);

        if (response.statusCode === 400) {
            // Refused: nothing is emailed.
            await expectNoMail(email);
        } else {
            // Accepted: the email names the inviter as the invitation stores it.
            const invitedBy = getResponseValue(response, "invited_by");
            const [message] = await receivedMail(email, 1);
            expect(message.Subject).not.toContain("[object Object]");
            expect(message.Subject).toBe(`${invitedBy} invited you to the team`);
        }
    });

    test('a CR/LF in invitedBy adds no recipient or header to the email', async () => {
        const client = new SkyrampClient();
        const email = uniqueAddress("inv-crlf");
        const victim = uniqueAddress("inv-victim");

        const response = await invite(client, email, namedRequestBody(email, `Sam\r\nBcc: ${victim}\r\nX-Injected: yes`));
        expect(response.statusCode).toBeLessThan(500);

        await expectNoMail(victim);
        // Accepted, the invitation emails its recipient; refused, it emails no one.
        const messages = response.statusCode === 201 ? await receivedMail(email, 1) : [];
        if (response.statusCode !== 201) await expectNoMail(email);
        for (const message of messages) {
            const headers = await (await fetch(`${MAILPIT}/api/v1/message/${message.ID}/headers`)).json();
            expect(Object.keys(headers)).not.toContain("X-Injected");
            expect(headers.Bcc ?? []).toEqual([]);
            expect(message.Bcc).toEqual([]);
        }
    });

    test('states the 7-day expiry after a named opening', async () => {
        const client = new SkyrampClient();
        const email = uniqueAddress("inv-named-expiry");

        const response = await invite(client, email, namedRequestBody(email, "Sam"));
        assert.strictEqual(response.statusCode, 201, 'status code');

        const [message] = await receivedMail(email, 1);
        expect(normalise(message.Text).trimEnd()).toBe(`Sam invited you to join the team.\n\n${EXPIRY}`);
    });

    test('states the 7-day expiry after the generic opening', async () => {
        const client = new SkyrampClient();
        const email = uniqueAddress("inv-generic-expiry");

        const response = await invite(client, email, JSON.stringify({ email }));
        assert.strictEqual(response.statusCode, 201, 'status code');

        const [message] = await receivedMail(email, 1);
        expect(normalise(message.Text).trimEnd()).toBe(`${GENERIC_OPENING}\n\n${EXPIRY}`);
    });
});

test('GET /health reports the API up with email on', async () => {
    const health = await fetch(`${URL}/health`);
    expect(health.status).toBe(200);
    expect(await health.json()).toEqual({ status: "ok", email: "on" });

    const items = await fetch(`${URL}/api/items`);
    expect(items.status).toBe(200);
    expect(Array.isArray((await items.json()).items)).toBe(true);
});
