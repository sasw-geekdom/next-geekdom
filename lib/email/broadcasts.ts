import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS, type BroadcastDoc, type MemberDoc } from "@/lib/firebase/collections";
import { loginStates } from "@/lib/admin/member-logins";
import { planOf } from "@/lib/membership";
import { url } from "@/lib/email/member-templates";
import type { AudienceMember } from "@/lib/email/audience";

/*
  MEMBER EMAILS STAFF WRITE (Settings → Emails → New email), the server
  side: who's current and reachable, and the unsubscribe links.

  UNSUBSCRIBE (December 2026): every member email carries a link that
  turns off Club announcements for that person — /unsubscribe, signed so
  nobody can unsubscribe someone else, and one-click for the mail apps that
  offer it (List-Unsubscribe). Billing, sign-in, Terms and booking emails
  aren't announcements and go out regardless. Members turn them back on at
  Profile.
*/

const CURRENT = ["active", "trialing", "past_due"];

export interface BroadcastRow {
  id: string;
  subject: string;
  status: BroadcastDoc["status"];
  look: BroadcastDoc["look"];
  audience: BroadcastDoc["audience"];
  createdBy: string;
  updatedAt: string;
  sentBy: string | null;
  sentAt: string | null;
  counts: BroadcastDoc["counts"] | null;
}

export function toRow(id: string, b: BroadcastDoc): BroadcastRow {
  return {
    id,
    subject: b.subject,
    status: b.status,
    look: b.look,
    audience: b.audience,
    createdBy: b.createdBy.name || b.createdBy.email,
    updatedAt: b.updatedAt.toDate().toISOString(),
    sentBy: b.sentBy ? b.sentBy.name || b.sentBy.email : null,
    sentAt: b.sentAt ? b.sentAt.toDate().toISOString() : null,
    counts: b.counts ?? null,
  };
}

export async function listBroadcasts(): Promise<BroadcastRow[]> {
  const snap = await getAdminDb().collection(COLLECTIONS.broadcasts).orderBy("updatedAt", "desc").limit(200).get();
  return snap.docs.map((d) => toRow(d.id, d.data() as BroadcastDoc));
}

/** Every current member, as the audience filters see them. One read of members, one listing of logins. */
export async function audienceMembers(): Promise<AudienceMember[]> {
  const [snap, logins] = await Promise.all([getAdminDb().collection(COLLECTIONS.members).get(), loginStates().catch(() => new Map())]);
  return snap.docs
    .map((d) => ({ id: d.id, m: d.data() as MemberDoc }))
    .filter(({ m }) => CURRENT.includes(m.status) && Boolean(m.email))
    .map(({ id, m }) => ({
      id,
      name: m.name,
      email: m.email.toLowerCase(),
      plan: planOf(m.plan).id,
      tags: (m.tags ?? []).map((t) => t.toLowerCase()),
      signedIn: logins.get(m.email.toLowerCase())?.state === "active",
      welcomed: Boolean(m.onboarding?.welcomedAt),
      unsubscribed: m.emailPrefs?.announcements === false,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

// ─── Unsubscribe ────────────────────────────────────────────────────────────

/*
  The signing key comes from the Resend key the site already has, so there
  is nothing new to set on Vercel. Rotating that key changes the links in
  emails already sent; the page then says the link is out of date and
  points to Profile, which always works.
*/
const key = () => `unsubscribe:${process.env.RESEND_API_KEY ?? "geekdom"}`;

export function unsubscribeToken(memberId: string): string {
  return createHmac("sha256", key()).update(memberId).digest("base64url").slice(0, 32);
}

export function unsubscribeValid(memberId: string, token: string): boolean {
  const want = Buffer.from(unsubscribeToken(memberId));
  const got = Buffer.from(token);
  return want.length === got.length && timingSafeEqual(want, got);
}

/** The link in the email: a page that asks first. */
export function unsubscribeUrl(memberId: string): string {
  return url(`/unsubscribe?m=${encodeURIComponent(memberId)}&t=${unsubscribeToken(memberId)}`);
}

/** The List-Unsubscribe header's target: mail apps POST to it (one click, no page). */
export function oneClickUnsubscribeUrl(memberId: string): string {
  return url(`/api/email/unsubscribe?m=${encodeURIComponent(memberId)}&t=${unsubscribeToken(memberId)}`);
}
