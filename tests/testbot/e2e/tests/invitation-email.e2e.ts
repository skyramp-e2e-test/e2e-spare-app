// Started from a Skyramp v1.3.56 contract draft of POST /api/invitations, then extended to read the
// invitation email that the API sends through Mailpit's HTTP API.

// Import of required libraries
const { test, expect, SkyrampClient, getBaseUrl, getResponseValue, uniqueSuffix } = require('@skyramp/skyramp');
const assert = require('assert');

// URLs for test requests
const URL = getBaseUrl("SKYRAMP_TEST_SERVICE_URL_API", "http://localhost:3000");
const MAILPIT_URL = getBaseUrl("SKYRAMP_TEST_SERVICE_URL_MAILPIT", "http://localhost:8025");

// Every address these tests invite starts with this, so a leftover email can be found and removed.
const ADDRESS_PREFIX = "tb-invite-";

const GENERIC_SUBJECT = "You are invited to the team";
const GENERIC_OPENING = "You have been invited to join the team.";
const EXPIRY_LINE = "This invitation expires in 7 days.";

type MailpitAddress = { Name: string; Address: string };
type MailpitMessage = {
    ID: string;
    From: MailpitAddress;
    To: MailpitAddress[];
    Cc: MailpitAddress[];
    Bcc: MailpitAddress[];
    Subject: string;
    Text: string;
};

// Addresses invited by the running test, whose emails are deleted from Mailpit when it ends.
let invitedAddresses: string[] = [];

function uniqueAddress(name: string): string {
    const address = uniqueSuffix(`${ADDRESS_PREFIX}${name}@b.test`);
    invitedAddresses.push(address);
    return address;
}

async function postInvitation(requestBody: string, email?: string) {
    // Invocation of Skyramp Client
    const client = new SkyrampClient();
    // The team API takes no authentication header
    const headers = {};

    // Execute Request
    return client.sendRequest({
        url: URL,
        path: "/api/invitations",
        method: "POST",
        body: requestBody,
        headers: headers,
        dataOverride: email === undefined ? undefined : { "email": email },
    });
}

async function mailpitGet(path: string) {
    const response = await fetch(MAILPIT_URL + path);
    assert.strictEqual(response.status, 200, `Mailpit GET ${path}`);
    return response.json();
}

async function messagesTo(address: string): Promise<{ ID: string; To: MailpitAddress[] }[]> {
    const result = await mailpitGet("/api/v1/search?query=" + encodeURIComponent(`to:"${address}"`));
    return result.messages;
}

// Waits until Mailpit holds exactly one email for the address, then reads it whole.
async function theOneEmailTo(address: string): Promise<MailpitMessage> {
    await expect.poll(async () => (await messagesTo(address)).length, { timeout: 10_000 }).toBe(1);
    const [summary] = await messagesTo(address);
    return mailpitGet(`/api/v1/message/${summary.ID}`);
}

// Mailpit keeps the line breaks the SMTP transfer gave the text (CRLF); compare lines as LF.
function textOf(message: MailpitMessage): string {
    return message.Text.replace(/\r\n/g, "\n");
}

test.afterEach(async () => {
    for (const address of invitedAddresses) {
        await fetch(MAILPIT_URL + "/api/v1/search?query=" + encodeURIComponent(`to:"${address}"`), { method: "DELETE" });
    }
    invitedAddresses = [];
});

test('with an inviter, the email subject names the inviter', async () => {
    const email = uniqueAddress("sam-subject");
    const response = await postInvitation(`{"email": "tb-invite-sam@b.test", "invitedBy": "Sam"}`, email);
    assert.strictEqual(response.statusCode, 201, 'status code');
    assert.strictEqual(getResponseValue(response, "emailed"), true, 'emailed');

    const message = await theOneEmailTo(email);
    assert.strictEqual(message.Subject, "Sam invited you to the team");
});

test('with an inviter, the email body opens by naming the inviter', async () => {
    const email = uniqueAddress("sam-body");
    const response = await postInvitation(`{"email": "tb-invite-sam@b.test", "invitedBy": "Sam"}`, email);
    assert.strictEqual(response.statusCode, 201, 'status code');

    const text = textOf(await theOneEmailTo(email));
    assert.ok(text.startsWith("Sam invited you to join the team."), `text starts with the inviter line: ${JSON.stringify(text)}`);
    assert.ok(!text.includes(GENERIC_OPENING), `text has no generic opening: ${JSON.stringify(text)}`);
});

test('with an inviter, the email body states the 7-day expiry after a blank line', async () => {
    const email = uniqueAddress("sam-expiry");
    const response = await postInvitation(`{"email": "tb-invite-sam@b.test", "invitedBy": "Sam"}`, email);
    assert.strictEqual(response.statusCode, 201, 'status code');

    const text = textOf(await theOneEmailTo(email));
    assert.ok(text.startsWith("Sam invited you to join the team.\n\n" + EXPIRY_LINE), `inviter line, blank line, expiry line: ${JSON.stringify(text)}`);
});

test('without an inviter, the email subject stays generic', async () => {
    const email = uniqueAddress("none-subject");
    const response = await postInvitation(`{"email": "tb-invite-none@b.test"}`, email);
    assert.strictEqual(response.statusCode, 201, 'status code');
    assert.strictEqual(getResponseValue(response, "emailed"), true, 'emailed');
    assert.strictEqual(getResponseValue(response, "invited_by"), null, 'invited_by');

    const message = await theOneEmailTo(email);
    assert.strictEqual(message.Subject, GENERIC_SUBJECT);
});

test('without an inviter, the email body opening stays generic', async () => {
    const email = uniqueAddress("none-body");
    const response = await postInvitation(`{"email": "tb-invite-none@b.test"}`, email);
    assert.strictEqual(response.statusCode, 201, 'status code');

    const text = textOf(await theOneEmailTo(email));
    assert.ok(text.startsWith(GENERIC_OPENING), `text starts with the generic opening: ${JSON.stringify(text)}`);
    assert.ok(!text.includes("undefined"), `no "undefined" in text: ${JSON.stringify(text)}`);
    assert.ok(!text.includes("null"), `no "null" in text: ${JSON.stringify(text)}`);
});

test('without an inviter, the email body states the 7-day expiry', async () => {
    const email = uniqueAddress("none-expiry");
    const response = await postInvitation(`{"email": "tb-invite-none@b.test"}`, email);
    assert.strictEqual(response.statusCode, 201, 'status code');

    const text = textOf(await theOneEmailTo(email));
    assert.ok(text.includes(EXPIRY_LINE), `text states the expiry: ${JSON.stringify(text)}`);
});

test('an empty inviter gets the same generic email as no inviter', async () => {
    const email = uniqueAddress("blank");
    const response = await postInvitation(`{"email": "tb-invite-blank@b.test", "invitedBy": ""}`, email);
    assert.strictEqual(response.statusCode, 201, 'status code');
    assert.strictEqual(getResponseValue(response, "invited_by"), null, 'invited_by');

    const message = await theOneEmailTo(email);
    assert.strictEqual(message.Subject, GENERIC_SUBJECT, 'subject');
    assert.ok(textOf(message).startsWith(GENERIC_OPENING + "\n\n" + EXPIRY_LINE), `generic text: ${JSON.stringify(message.Text)}`);
});


test('a null inviter gets the same generic email as no inviter', async () => {
    const email = uniqueAddress("blank");
    const response = await postInvitation(`{"email": "tb-invite-blank@b.test", "invitedBy": null}`, email);
    assert.strictEqual(response.statusCode, 201, 'status code');
    assert.strictEqual(getResponseValue(response, "invited_by"), null, 'invited_by');

    const message = await theOneEmailTo(email);
    assert.strictEqual(message.Subject, GENERIC_SUBJECT, 'subject');
    assert.ok(textOf(message).startsWith(GENERIC_OPENING + "\n\n" + EXPIRY_LINE), `generic text: ${JSON.stringify(message.Text)}`);
});

test('a non-ASCII inviter name appears intact in the subject and body', async () => {
    const email = uniqueAddress("zoe");
    const response = await postInvitation(`{"email": "tb-invite-zoe@b.test", "invitedBy": "Zoë 🎉"}`, email);
    assert.strictEqual(response.statusCode, 201, 'status code');

    const message = await theOneEmailTo(email);
    assert.strictEqual(message.Subject, "Zoë 🎉 invited you to the team", 'subject');
    assert.ok(textOf(message).startsWith("Zoë 🎉 invited you to join the team."), `text: ${JSON.stringify(message.Text)}`);
});

test('a CR/LF in the inviter name adds no header or recipient to the email', async () => {
    const email = uniqueAddress("crlf");
    const response = await postInvitation(`{"email": "tb-invite-crlf@b.test", "invitedBy": "Sam\\r\\nBcc: evil@x.test"}`, email);
    assert.strictEqual(response.statusCode, 201, 'status code');

    const message = await theOneEmailTo(email);
    assert.deepStrictEqual(message.To.map((to) => to.Address), [email], 'To');
    assert.deepStrictEqual(message.Bcc, [], 'Bcc');
    const headers = await mailpitGet(`/api/v1/message/${message.ID}/headers`);
    assert.strictEqual(headers["Bcc"], undefined, 'no Bcc header');
    assert.strictEqual(headers["Subject"].length, 1, 'one Subject header');
    assert.deepStrictEqual(headers["To"], [email], 'To header');
    assert.deepStrictEqual(await messagesTo("evil@x.test"), [], 'no email to the injected address');
});
