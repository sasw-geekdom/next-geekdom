"use server";

import { requireAdmin } from "@/lib/auth/session";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS, type ActivityDoc, type ApplicationDoc, type EmailLogDoc, type MemberDoc } from "@/lib/firebase/collections";
import { emailsTo } from "@/lib/email/log";

/*
  WHAT HAS HAPPENED TO THIS MEMBER — the slide-out's History, and the phone
  number from their application (Jesse, December 2026: "did anyone email
  Gene?" meant searching the activity log).

  One read of each source, merged newest first:
    · the APPLICATION: when they applied, and every decision on it (who,
      when, the note) — including Airtable's, from the import;
    · the RECORD: joined, invited to the portal, terms agreed / reminded;
    · the EMAIL LOG: every email the site sent them, and whether it
      arrived (Resend's delivery events — app/api/resend/webhook);
    · the ACTIVITY LOG: every staff change and email about them. Entries
      carry the member's name as their label (or a link to their record),
      so they're matched that way; bulk lines ("linked 49 members") aren't
      about one person and don't appear.

  Read only, every admin. Notes about a person stay on their record: an
  application's research write-up is never copied here, only that it moved.
*/

export interface HistoryEvent {
  at: string; // ISO
  what: string;
  who: string | null;
  note?: string;
}

/** A US number as (210) 381-2710; anything else as typed. */
function formatPhone(raw: string | undefined | null): string | null {
  const v = (raw ?? "").trim();
  if (!v) return null;
  const d = v.replace(/\D/g, "");
  const ten = d.length === 11 && d.startsWith("1") ? d.slice(1) : d.length === 10 ? d : null;
  return ten ? `(${ten.slice(0, 3)}) ${ten.slice(3, 6)}-${ten.slice(6)}` : v;
}

const EMAIL_STATUS: Record<EmailLogDoc["status"], string> = {
  sent: "Sent",
  delayed: "Delayed — their mail server hasn't taken it yet",
  delivered: "Delivered",
  bounced: "Bounced — the address didn't accept it",
  complained: "Marked as spam",
  failed: "Didn't send",
};

const iso = (t: { toDate(): Date } | undefined | null) => (t ? t.toDate().toISOString() : null);

export async function memberDetails(memberId: string): Promise<{ phone: string | null; history: HistoryEvent[] }> {
  await requireAdmin();
  if (typeof memberId !== "string" || !memberId) return { phone: null, history: [] };
  const db = getAdminDb();
  const m = (await db.collection(COLLECTIONS.members).doc(memberId).get()).data() as MemberDoc | undefined;
  if (!m) return { phone: null, history: [] };

  const [appSnap, activity, emails] = await Promise.all([
    m.applicationId ? db.collection(COLLECTIONS.applications).doc(m.applicationId).get() : Promise.resolve(null),
    // One orderBy, filtered after the read — the activity log's own rule (no composite index).
    db.collection(COLLECTIONS.activity).orderBy("at", "desc").limit(2000).get(),
    // Every email the site sent them (lib/email/log.ts) — what, when, and whether it arrived.
    emailsTo(m.email).catch(() => []),
  ]);
  const app = appSnap?.exists ? (appSnap.data() as ApplicationDoc) : null;

  const events: HistoryEvent[] = [];
  const push = (at: string | null, what: string, who: string | null = null, note?: string) => at && events.push({ at, what, who, ...(note ? { note } : {}) });

  if (app) {
    push(iso(app.createdAt), app.source === "airtable" ? "Applied (Airtable)" : "Applied on geekdom.com");
    for (const d of app.decisions ?? []) {
      const outcome = d.outcome.charAt(0).toUpperCase() + d.outcome.slice(1);
      push(iso(d.at), d.stage === "initial" ? `Research: ${d.outcome}` : `Application: ${outcome}`, d.by || null, d.note);
    }
  }
  push(iso(m.joinedAt), "Became a member");
  if (m.terms) push(iso(m.terms.acceptedAt), `Agreed to the Terms of Membership (${m.terms.version})`);

  // The activity log: their name as the label, or a link to their record.
  const name = m.name.trim().toLowerCase();
  const seenInvite = { v: false };
  for (const d of activity.docs) {
    const a = d.data() as ActivityDoc;
    const label = (a.label ?? "").trim().toLowerCase();
    const about = (a.href ?? "").includes(memberId) || label === name || label.startsWith(`${name} `) || label.startsWith(`${name} —`);
    if (!about) continue;
    if (/portal invitation/.test(a.action)) seenInvite.v = true;
    const what = `${a.action.charAt(0).toUpperCase()}${a.action.slice(1)}${label === name ? "" : ` · ${a.label}`}`;
    push(iso(a.at), what, a.actor?.name || a.actor?.email || null);
  }
  // An invitation sent in a wave is logged as a count, not per person — the record's stamp says it.
  if (m.portalInvitedAt && !seenInvite.v) push(iso(m.portalInvitedAt), "Sent the portal invitation");

  for (const e of emails) push(iso(e.at), `Emailed: ${e.subject}`, null, `${EMAIL_STATUS[e.status]}${e.redirected ? " · on a test copy, so it went to the test inbox" : ""}`);

  events.sort((a, b) => b.at.localeCompare(a.at));
  return { phone: formatPhone(app?.phone), history: events.slice(0, 60) };
}
