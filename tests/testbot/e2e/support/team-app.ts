// Shared helpers for the team API tests: the app's addresses, its database and the Mailpit inbox it sends to.
import { execFileSync } from "child_process";
import { uniqueSuffix } from "@skyramp/skyramp";

export const API_URL = process.env.SKYRAMP_TEST_SERVICE_URL_API || "http://localhost:3000";
export const MAILPIT_URL = process.env.SKYRAMP_TEST_SERVICE_URL_MAILPIT || "http://localhost:8025";
const DB_CONTAINER = process.env.DB_CONTAINER || "skyramp-sut-db";

/** A run-unique invitee address with the given prefix, on the probe.test domain. */
export function uniqueInvitee(prefix: string): string {
  return uniqueSuffix(`${prefix}@probe.test`);
}

/** Runs one SQL statement in the app's database and returns its unaligned, tuples-only output. */
export function psql(sql: string): string {
  return execFileSync("docker", ["exec", DB_CONTAINER, "psql", "-U", "app", "-d", "app", "-tAc", sql], {
    encoding: "utf8",
  }).trim();
}

const sqlText = (value: string) => `'${value.replace(/'/g, "''")}'`;

export interface MailpitAddress {
  Name: string;
  Address: string;
}

export interface MailpitMessage {
  ID: string;
  From: MailpitAddress;
  To: MailpitAddress[];
  Subject: string;
  Text: string;
}

interface MailpitSearch {
  messages_count: number;
  messages: { ID: string }[];
}

const searchUrl = (to: string) => `${MAILPIT_URL}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`;

/** The Mailpit search result for mail to this address, read once. */
export async function searchMail(to: string): Promise<MailpitSearch> {
  const res = await fetch(searchUrl(to));
  if (!res.ok) throw new Error(`Mailpit search answered ${res.status}`);
  return (await res.json()) as MailpitSearch;
}

/** Waits (up to ~5s) until Mailpit has caught mail to this address, and returns the search result. */
export async function waitForMail(to: string, timeoutMs = 5000): Promise<MailpitSearch> {
  const end = Date.now() + timeoutMs;
  let found = await searchMail(to);
  while (found.messages_count === 0 && Date.now() < end) {
    await new Promise((resolve) => setTimeout(resolve, 200));
    found = await searchMail(to);
  }
  if (found.messages_count === 0) throw new Error(`no email to ${to} reached Mailpit within ${timeoutMs}ms`);
  return found;
}

/** The whole message, subject and text included, as Mailpit caught it. */
export async function readMail(id: string): Promise<MailpitMessage> {
  const res = await fetch(`${MAILPIT_URL}/api/v1/message/${id}`);
  if (!res.ok) throw new Error(`Mailpit message ${id} answered ${res.status}`);
  return (await res.json()) as MailpitMessage;
}

/** The one email caught for this address (the first, when there are more). */
export async function invitationEmailTo(to: string): Promise<MailpitMessage> {
  const found = await waitForMail(to);
  return readMail(found.messages[0].ID);
}

/** Mail text with CRLF line ends made LF and the trailing newline trimmed. */
export function normaliseText(text: string): string {
  return text.replace(/\r\n/g, "\n").replace(/\n+$/, "");
}

/** Removes the invitations and the caught mail of these addresses; the API has no delete route for invitations. */
export async function removeInvitations(emails: string[]): Promise<void> {
  if (emails.length === 0) return;
  psql(`DELETE FROM invitations WHERE email IN (${emails.map(sqlText).join(", ")})`);
  for (const email of emails) {
    await fetch(searchUrl(email), { method: "DELETE" });
  }
}
