"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { adminAllowed, requireAdmin } from "@/lib/auth/session";
import { MANAGEMENT_ONLY_MESSAGE } from "@/lib/auth/roles";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS, type BroadcastDoc } from "@/lib/firebase/collections";
import { audienceMembers, oneClickUnsubscribeUrl, unsubscribeUrl } from "@/lib/email/broadcasts";
import { recipients, type Audience } from "@/lib/email/audience";
import { bodyIsEmpty, renderLetter, safeButtonHref, type Letter } from "@/lib/email/letter";
import { EMAIL_FROM, deliveryFor, getResend, sendSafely } from "@/lib/email/resend";
import { logEmail } from "@/lib/email/log";
import { logActivity } from "@/lib/admin/activity";
import { CONTACT_EMAIL } from "@/lib/site";
import { url } from "@/lib/email/member-templates";
import { hasEnv } from "@/lib/env";

/*
  MEMBER EMAILS STAFF WRITE (Settings → Emails → New email; December 2026).

  · Every admin can WRITE a draft, and send a test to themselves.
  · Only Management SENDS (`emails.manage`) — it speaks for Geekdom to the
    whole Club. The recipients are worked out HERE, from the audience, at
    the moment of sending: never a list from the browser.
  · Each person gets their OWN copy (nobody sees anyone else's address),
    with {first name} filled in and their own unsubscribe link, plus the
    one-click unsubscribe header mail apps show. Anyone who unsubscribed
    is skipped.
  · Sent in batches of 100 through Resend. A draft moves to "sending" in a
    transaction first, so a double click can't send it twice.
  · Every copy is in the email log (each member's History), and the send
    is in the activity log with its count.
*/

type Result = { ok: boolean; message: string; id?: string; fieldErrors?: Record<string, string> };

const audienceSchema = z.object({
  kind: z.enum(["all", "plan", "tag", "never-signed-in", "not-finished", "people"]),
  plan: z.enum(["solo", "team", "enterprise"]).optional(),
  tag: z.string().trim().max(60).optional(),
  ids: z.array(z.string().max(80)).max(2000).optional(),
  removed: z.array(z.string().max(80)).max(2000).optional(),
});

const schema = z.object({
  subject: z.string({ error: "Give it a subject." }).trim().min(1, "Give it a subject.").max(150, "Keep the subject under 150 characters."),
  preheader: z.string().trim().max(200, "Keep the preview line under 200 characters.").catch(""),
  look: z.enum(["branded", "plain"]),
  body: z.string().max(100_000, "That's too long for one email."),
  button: z
    .object({ label: z.string().trim().max(60, "Keep the button under 60 characters."), href: z.string().trim().max(2000) })
    .nullable(),
  audience: audienceSchema,
  replyTo: z.enum(["club", "sender"]),
});

export type BroadcastInput = z.input<typeof schema>;

function check(input: BroadcastInput): { ok: true; data: z.output<typeof schema> } | { ok: false; errors: Record<string, string> } {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const i of parsed.error.issues) errors[String(i.path[0] ?? "form")] ??= i.message;
    return { ok: false, errors };
  }
  const d = parsed.data;
  const errors: Record<string, string> = {};
  if (d.button && (d.button.label || d.button.href)) {
    if (!d.button.label) errors.button = "Give the button a label, or remove it.";
    else if (!safeButtonHref(d.button.href)) errors.button = "The button's link must start with https:// (or mailto:).";
  }
  if (d.audience.kind === "plan" && !d.audience.plan) errors.audience = "Pick a plan.";
  if (d.audience.kind === "tag" && !d.audience.tag) errors.audience = "Pick a tag.";
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, data: { ...d, button: d.button && d.button.label ? d.button : null } };
}

const who = (u: { email: string; name?: string | null }) => ({ email: u.email, name: u.name ?? null });
const refresh = () => revalidatePath("/portal/admin/emails", "layout");

/** Save a draft — new (id null) or one already started. Any admin. */
export async function saveBroadcast(id: string | null, input: BroadcastInput): Promise<Result> {
  const me = await requireAdmin();
  const c = check(input);
  if (!c.ok) return { ok: false, message: "Check the highlighted fields.", fieldErrors: c.errors };
  const db = getAdminDb();
  const now = Timestamp.now();
  if (id) {
    const ref = db.collection(COLLECTIONS.broadcasts).doc(id);
    const done = await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const b = snap.data() as BroadcastDoc | undefined;
      if (!b) return "missing";
      if (b.status !== "draft") return "sent";
      tx.update(ref, { ...c.data, updatedAt: now });
      return "ok";
    });
    if (done === "missing") return { ok: false, message: "That draft is gone." };
    if (done === "sent") return { ok: false, message: "That email has already gone out, so it can't change." };
    refresh();
    return { ok: true, message: "Draft saved.", id };
  }
  const ref = await db.collection(COLLECTIONS.broadcasts).add({ ...c.data, status: "draft", createdBy: who(me), createdAt: now, updatedAt: now } satisfies BroadcastDoc);
  await logActivity(me, { area: "emails", action: "started an email to members", label: c.data.subject, href: `/portal/admin/emails/members/${ref.id}` });
  refresh();
  return { ok: true, message: "Draft saved.", id: ref.id };
}

export async function deleteBroadcast(id: string): Promise<Result> {
  const me = await requireAdmin();
  const ref = getAdminDb().collection(COLLECTIONS.broadcasts).doc(id);
  const b = (await ref.get()).data() as BroadcastDoc | undefined;
  if (!b) return { ok: true, message: "Deleted." };
  if (b.status !== "draft") return { ok: false, message: "A sent email stays on the record." };
  await ref.delete();
  await logActivity(me, { area: "emails", action: "deleted the draft", label: b.subject, href: "/portal/admin/emails" });
  refresh();
  return { ok: true, message: "Deleted." };
}

const letterOf = (d: Pick<BroadcastDoc, "subject" | "preheader" | "look" | "body" | "button">): Letter => ({ subject: d.subject, preheader: d.preheader, look: d.look, body: d.body, button: d.button });

/** The draft as you have it now, to your own address. Any admin. */
export async function sendBroadcastTest(input: BroadcastInput): Promise<Result> {
  const me = await requireAdmin();
  const c = check(input);
  if (!c.ok) return { ok: false, message: "Check the highlighted fields first.", fieldErrors: c.errors };
  if (bodyIsEmpty(c.data.body)) return { ok: false, message: "Write something first.", fieldErrors: { body: "Write something first." } };
  const r = renderLetter(letterOf(c.data), { name: me.name ?? me.email }, null);
  const sent = await sendSafely({
    to: me.email,
    mail: { subject: r.subject, preheader: r.preheader, html: r.html, text: r.text },
    subjectPrefix: "[Test] ",
    replyTo: c.data.replyTo === "sender" ? me.email : CONTACT_EMAIL,
  });
  return sent ? { ok: true, message: `Sent to ${me.email}.` } : { ok: false, message: "It didn't send — try again in a minute." };
}

/** Send it. Management only; the recipients are decided here, now. */
export async function sendBroadcast(id: string): Promise<Result> {
  const me = await adminAllowed("emails.manage");
  if (!me) return { ok: false, message: MANAGEMENT_ONLY_MESSAGE };
  if (!hasEnv(process.env.RESEND_API_KEY)) return { ok: false, message: "Email isn't set up on this copy of the site." };
  const db = getAdminDb();
  const ref = db.collection(COLLECTIONS.broadcasts).doc(id);

  // Draft → sending, once.
  const claimed = await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const b = snap.data() as BroadcastDoc | undefined;
    if (!b || b.status !== "draft") return null;
    tx.update(ref, { status: "sending", sentBy: who(me), sentAt: Timestamp.now() });
    return b;
  });
  if (!claimed) return { ok: false, message: "That email has already gone out (or is going now)." };
  if (bodyIsEmpty(claimed.body)) {
    await ref.update({ status: "draft", sentBy: FieldValue.delete(), sentAt: FieldValue.delete() });
    return { ok: false, message: "Write something first." };
  }

  const { to, unsubscribed } = recipients(await audienceMembers(), claimed.audience as Audience);
  if (!to.length) {
    await ref.update({ status: "draft", sentBy: FieldValue.delete(), sentAt: FieldValue.delete() });
    return { ok: false, message: "Nobody is in that list right now." };
  }

  const letter = letterOf(claimed);
  const replyTo = claimed.replyTo === "sender" ? me.email : CONTACT_EMAIL;
  let sent = 0;
  let failed = 0;
  for (let i = 0; i < to.length; i += 100) {
    const chunk = to.slice(i, i + 100);
    const messages = chunk.map((m) => {
      const unsub = unsubscribeUrl(m.id);
      const r = renderLetter(letter, m, unsub);
      const d = deliveryFor(m.email, r.subject);
      return {
        from: EMAIL_FROM,
        to: d.to,
        subject: d.subject,
        html: r.html,
        text: r.text,
        replyTo,
        headers: { "List-Unsubscribe": `<${oneClickUnsubscribeUrl(m.id)}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
        redirected: d.redirected,
      };
    });
    try {
      const { data, error } = await getResend().batch.send(messages.map((m) => ({ from: m.from, to: m.to, subject: m.subject, html: m.html, text: m.text, replyTo: m.replyTo, headers: m.headers })));
      if (error || !data) {
        console.error("[broadcast] batch rejected", error);
        failed += chunk.length;
        continue;
      }
      sent += chunk.length;
      await logEmail(
        chunk.map((m, k) => ({ to: m.email, key: "broadcast", subject: messages[k].subject.replace(/^\[to [^\]]*\] /, ""), resendId: data.data[k]?.id ?? null, broadcastId: id, ...(messages[k].redirected ? { redirected: true } : {}) })),
      );
    } catch (err) {
      console.error("[broadcast] batch threw", err);
      failed += chunk.length;
    }
  }

  await ref.update({ status: sent ? "sent" : "draft", counts: { sent, failed, unsubscribed: unsubscribed.length }, ...(sent ? {} : { sentBy: FieldValue.delete(), sentAt: FieldValue.delete() }) });
  if (sent) await logActivity(me, { area: "emails", action: `emailed ${sent} member${sent === 1 ? "" : "s"}`, label: claimed.subject, href: `/portal/admin/emails/members/${id}` });
  refresh();
  if (!sent) return { ok: false, message: "It didn't send — nothing went out. Try again in a minute." };
  return {
    ok: true,
    message: `Sent to ${sent} member${sent === 1 ? "" : "s"}.${failed ? ` ${failed} didn't send.` : ""}${unsubscribed.length ? ` ${unsubscribed.length} skipped (unsubscribed).` : ""}`,
  };
}

/*
  THE COWORKS HEADS-UP (Move from Coworks, December 2026): a DRAFT, not a
  send — written for exactly the members picked, opened in the composer so
  the team reads it, changes anything, and Management sends it like any
  member email. Same card, same price, nothing to do: no dollar figure in
  the words (it lives in Stripe, never in copy).
*/
const para = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
const HEADS_UP_BODY = JSON.stringify({
  type: "doc",
  content: [
    para("Hi {first name},"),
    para("Your Geekdom Club membership is billed through Coworks today. We're moving it to Geekdom's own billing, where you'll see it in the member portal alongside your profile and receipts."),
    para("Nothing changes for you: the same card, the same price, on the same day of the month. You won't be charged twice, and there's nothing you need to do."),
    para("Questions? Reply to this email and the Club team will answer."),
  ],
});

export async function draftCoworksHeadsUp(memberIds: string[]): Promise<Result> {
  if (!Array.isArray(memberIds) || !memberIds.length) return { ok: false, message: "Pick at least one member." };
  return saveBroadcast(null, {
    subject: "Your Club billing is moving to Geekdom",
    preheader: "Same card, same price, same day of the month. Nothing to do.",
    look: "branded",
    body: HEADS_UP_BODY,
    button: { label: "Open the member portal", href: url("/portal") },
    audience: { kind: "people", ids: memberIds.filter((id) => typeof id === "string").slice(0, 2000) },
    replyTo: "club",
  });
}
