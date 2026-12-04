import "server-only";

import { unstable_cache } from "next/cache";
import { dataKey, getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS, EMAIL_SETTINGS_DOC } from "@/lib/firebase/collections";
import type { Email } from "@/lib/email/member-templates";

/*
  STAFF'S EDITS TO THE AUTOMATED EMAILS (Settings → Emails, December 2026).
  One doc, `settings/emails`, holding ONLY what someone changed:
  `{ values: { receipt: { heading: "…" } } }`. Anything absent is the
  wording the email shipped with (`editable()` in member-templates.ts), so
  an empty doc — or no database — sends today's emails word for word.

  Site copy's pattern: cached with a tag and a 60-second expiry, so a save
  reaches this copy of the site at once (updateTag) and every other copy
  within a minute. The cached read throws on error (never cached as the
  answer); the getter falls back to no edits.
*/

export const EMAIL_EDITS_TAG = "email-copy";

export type EmailEdits = Record<string, Record<string, string>>;

export const emailEditsRef = () => getAdminDb().collection(COLLECTIONS.settings).doc(EMAIL_SETTINGS_DOC);

/** Uncached — the admin must see its own writes. */
export async function readEmailEdits(): Promise<EmailEdits> {
  const snap = await emailEditsRef().get();
  const values = (snap.data()?.values ?? {}) as Record<string, unknown>;
  const out: EmailEdits = {};
  for (const [key, fields] of Object.entries(values)) {
    if (!fields || typeof fields !== "object") continue;
    const clean = Object.fromEntries(Object.entries(fields as Record<string, unknown>).filter(([, v]) => typeof v === "string")) as Record<string, string>;
    if (Object.keys(clean).length) out[key] = clean;
  }
  return out;
}

const cached = unstable_cache(readEmailEdits, [dataKey("email-copy:v1")], { tags: [EMAIL_EDITS_TAG], revalidate: 60 });

/** For sending: never throws. */
export async function getEmailEdits(): Promise<EmailEdits> {
  try {
    return await cached();
  } catch {
    return {};
  }
}

/** The email with staff's saved wording, if it has any. */
export async function withEdits(mail: Email): Promise<Email> {
  if (!mail.edit) return mail;
  const edits = (await getEmailEdits())[mail.edit.key];
  return edits ? mail.edit.apply(edits) : mail;
}
