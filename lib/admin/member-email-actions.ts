"use server";

import { revalidatePath } from "next/cache";
import { Timestamp } from "firebase-admin/firestore";
import { requireAdmin } from "@/lib/auth/session";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS, type MemberDoc } from "@/lib/firebase/collections";
import { loginStates } from "@/lib/admin/member-logins";
import { sendSafely } from "@/lib/email/resend";
import { portalInviteEmail, termsReminderEmail } from "@/lib/email/member-templates";
import { logActivity } from "@/lib/admin/activity";
import { termsCurrent } from "@/lib/terms";
import { currentTermsVersion } from "@/lib/terms-server";

/*
  ONE MEMBER'S PORTAL EMAILS, from their slide-out's Portal section (Jesse,
  December 2026). EVERY ADMIN, and the invitation works BEFORE LAUNCH —
  one person at a time; the waves (invite-actions.ts) stay locked until
  launch. Each says what it sent, stamps the record, and is logged.

    · sendPortalInvite  the same "your member portal is open" email as the
                        waves; stamps portalInvitedAt, so a later wave skips
                        them. A resend is allowed (the button says Resend).
    · sendTermsReminder only to someone who has USED the portal and hasn't
                        agreed to the current terms — the case once Geekdom
                        sends new terms. Someone who never signed in is asked
                        on their first visit; the invitation covers them.
*/

type Done = { ok: boolean; message: string };
const CURRENT = ["active", "trialing", "past_due"];

async function load(memberId: string) {
  if (typeof memberId !== "string" || !memberId) throw new Error("Missing member.");
  const ref = getAdminDb().collection(COLLECTIONS.members).doc(memberId);
  const m = (await ref.get()).data() as MemberDoc | undefined;
  if (!m) throw new Error("That member no longer exists.");
  if (!CURRENT.includes(m.status)) throw new Error(`${m.name}'s membership isn't active, so they can't sign in.`);
  return { ref, m };
}

export async function sendPortalInvite(memberId: string): Promise<Done> {
  const admin = await requireAdmin();
  try {
    const { ref, m } = await load(memberId);
    const again = Boolean(m.portalInvitedAt);
    const mail = portalInviteEmail({ name: m.name });
    if (!(await sendSafely({ to: m.email, subject: mail.subject, html: mail.html, text: mail.text }))) return { ok: false, message: "The email didn't go out. Try again in a minute." };
    await ref.update({ portalInvitedAt: Timestamp.now() });
    await logActivity(admin, { area: "members", action: again ? "resent the portal invitation to" : "sent the portal invitation to", label: m.name, href: `/portal/admin/members?m=${memberId}` });
    revalidatePath("/portal/admin/members");
    return { ok: true, message: `Invitation sent to ${m.email}.` };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Couldn't send it." };
  }
}

export async function sendTermsReminder(memberId: string): Promise<Done> {
  const admin = await requireAdmin();
  try {
    const { ref, m } = await load(memberId);
    if (termsCurrent(m.terms, await currentTermsVersion())) return { ok: false, message: `${m.name} has already agreed to the current terms.` };
    const logins = await loginStates().catch(() => new Map());
    if (logins.get(m.email)?.state !== "active") return { ok: false, message: `${m.name} hasn't signed in yet. The invitation covers it: they agree on their first visit.` };
    const mail = termsReminderEmail({ name: m.name, updated: Boolean(m.terms) });
    if (!(await sendSafely({ to: m.email, subject: mail.subject, html: mail.html, text: mail.text }))) return { ok: false, message: "The email didn't go out. Try again in a minute." };
    await ref.update({ termsRemindedAt: Timestamp.now() });
    await logActivity(admin, { area: "members", action: "sent a terms reminder to", label: m.name, href: `/portal/admin/members?m=${memberId}` });
    revalidatePath("/portal/admin/members");
    return { ok: true, message: `Reminder sent to ${m.email}.` };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Couldn't send it." };
  }
}
