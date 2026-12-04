"use server";

import { revalidatePath, updateTag } from "next/cache";
import { adminAllowed, requireAdmin } from "@/lib/auth/session";
import { MANAGEMENT_ONLY_MESSAGE } from "@/lib/auth/roles";
import { CATALOG } from "@/lib/email/catalog";
import { sendSafely } from "@/lib/email/resend";
import { EMAIL_EDITS_TAG, emailEditsRef, readEmailEdits } from "@/lib/email/edits";
import { tokensIn } from "@/lib/email/member-templates";
import { logActivity } from "@/lib/admin/activity";
import { getAdminDb } from "@/lib/firebase/admin";
import { FieldPath, FieldValue } from "firebase-admin/firestore";

/*
  SETTINGS → EMAILS, the automated emails.

  "SEND A TEST TO ME": the sample of one email, with any saved wording, to
  the signed-in admin's own address — never anyone else's, never chosen in
  the browser. Subject marked "[Test]". EMAIL_REDIRECT_TO still applies.

  EDITING THE WORDING (December 2026; Management — `emails.manage`): the
  fields `editable()` declares for that email, and nothing else. Only
  fields that DIFFER from the shipped wording are stored, so saving the
  original back (or Reset) puts the email back on the code's text. Merge
  fields must be ones the email offers — an unknown {name} would go out as
  typed. Every save is a transaction over the one doc and is logged.
*/

type Result = { ok: boolean; message: string };

const LIMITS = { subject: 150, preheader: 200 } as Record<string, number>;
const FIELD_MAX = 800;

function entryFor(key: string) {
  const entry = CATALOG.find((e) => e.key === key);
  const sample = entry?.build();
  return entry && sample?.edit ? { entry, edit: sample.edit } : null;
}

export async function sendTestEmail(key: string): Promise<Result> {
  const me = await requireAdmin();
  const entry = CATALOG.find((e) => e.key === key);
  if (!entry) return { ok: false, message: "That email isn't in the list." };
  const sent = await sendSafely({ to: me.email, mail: entry.build(), subjectPrefix: "[Test] " });
  return sent ? { ok: true, message: `Sent to ${me.email}, with the saved wording.` } : { ok: false, message: "It didn't send — try again in a minute." };
}

/** What a draft of the wording looks like — the sample, re-rendered. Read only. */
export async function previewEmailEdit(key: string, fields: Record<string, string>): Promise<{ subject: string; preheader: string; html: string } | null> {
  await requireAdmin();
  const found = entryFor(key);
  if (!found) return null;
  const mail = found.edit.apply(clean(found.edit.defaults, fields));
  return { subject: mail.subject, preheader: mail.preheader, html: mail.html };
}

function clean(defaults: Record<string, string>, fields: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const k of Object.keys(defaults)) {
    const v = fields?.[k];
    if (typeof v === "string") out[k] = v.replace(/\r\n/g, "\n").trim();
  }
  return out;
}

export async function saveEmailEdit(key: string, fields: Record<string, string>): Promise<Result & { fieldErrors?: Record<string, string> }> {
  const me = await adminAllowed("emails.manage");
  if (!me) return { ok: false, message: MANAGEMENT_ONLY_MESSAGE };
  const found = entryFor(key);
  if (!found) return { ok: false, message: "That email isn't in the list." };
  const { edit, entry } = found;
  const values = clean(edit.defaults, fields);

  const errors: Record<string, string> = {};
  for (const [k, v] of Object.entries(values)) {
    if (edit.required.includes(k) && !v) errors[k] = "This one can't be blank.";
    const max = LIMITS[k] ?? FIELD_MAX;
    if (v.length > max) errors[k] = `Keep it under ${max} characters.`;
    if (k === "subject" || k === "preheader") if (/\n/.test(v)) errors[k] = "One line.";
    const unknown = tokensIn(v).filter((t) => !edit.tokens.includes(t));
    if (unknown.length) errors[k] = `This email can't fill in {${unknown[0]}}. It can use: ${edit.tokens.map((t) => `{${t}}`).join(", ") || "none"}.`;
  }
  if (Object.keys(errors).length) return { ok: false, message: "Check the highlighted fields.", fieldErrors: errors };

  // Only what differs from the shipped wording is stored.
  const changed = Object.fromEntries(Object.entries(values).filter(([k, v]) => v !== edit.defaults[k]));
  await getAdminDb().runTransaction(async (tx) => {
    const ref = emailEditsRef();
    await tx.get(ref);
    // mergeFields REPLACES this email's map whole — a plain merge would keep a field set back to its original.
    tx.set(ref, { values: { [key]: Object.keys(changed).length ? changed : FieldValue.delete() }, updatedAt: FieldValue.serverTimestamp() }, { mergeFields: [new FieldPath("values", key), "updatedAt"] });
  });
  updateTag(EMAIL_EDITS_TAG);
  revalidatePath("/portal/admin/emails", "layout");
  await logActivity(me, { area: "emails", action: Object.keys(changed).length ? "edited the email" : "reset the email", label: entry.title, href: `/portal/admin/emails/automatic/${key}` });
  return { ok: true, message: Object.keys(changed).length ? "Saved. It goes out with this wording from now on." : "Saved — it's back to the original wording." };
}

export async function resetEmailEdit(key: string): Promise<Result> {
  const me = await adminAllowed("emails.manage");
  if (!me) return { ok: false, message: MANAGEMENT_ONLY_MESSAGE };
  const found = entryFor(key);
  if (!found) return { ok: false, message: "That email isn't in the list." };
  const edits = await readEmailEdits();
  if (!edits[key]) return { ok: true, message: "It already uses the original wording." };
  await emailEditsRef().set({ values: { [key]: FieldValue.delete() }, updatedAt: FieldValue.serverTimestamp() }, { mergeFields: [new FieldPath("values", key), "updatedAt"] });
  updateTag(EMAIL_EDITS_TAG);
  revalidatePath("/portal/admin/emails", "layout");
  await logActivity(me, { area: "emails", action: "reset the email", label: found.entry.title, href: `/portal/admin/emails/automatic/${key}` });
  return { ok: true, message: "Back to the original wording." };
}
