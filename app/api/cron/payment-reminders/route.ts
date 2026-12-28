import { approvedInAirtable } from "@/lib/application-research";
import { NextResponse } from "next/server";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS, normalizeApplicationStatus, type ApplicationDecision, type ApplicationDoc } from "@/lib/firebase/collections";
import { env } from "@/lib/env";
import { planOf } from "@/lib/membership";
import { canCheckout, createCheckoutSession } from "@/lib/stripe/server";
import { sendSafely } from "@/lib/email/resend";
import { paymentReminderEmail } from "@/lib/email/application-templates";
import { logActivity } from "@/lib/admin/activity";

/*
  THE PAYMENT REMINDER — a daily scheduled job (vercel.json `crons`, 9:30 AM
  Central; Jesse, December 2026: approved applicants who never paid got no
  nudge, and staff couldn't see how long they'd waited).

  Who: an application APPROVED IN THIS ADMIN, on Solo or Team (Enterprise and
  complimentary are members at approval), that hasn't paid, whose payment link went out
  at least 7 days ago, and that hasn't been reminded. ONCE (`paymentRemindedAt`),
  with a FRESH checkout link — the first has likely expired. Skipped: anyone
  already a current member under that email, and anyone approved back in
  Airtable (approvedInAirtable — decided and told there). The step goes in the application's history and the
  activity log, with "Geekdom (automatic)" as who.

  Vercel calls it with `Authorization: Bearer $CRON_SECRET`; unset, it
  refuses (fails closed). On a copy that can't take payment — no Stripe, or
  view-only billing — it sends nothing.
*/

export const dynamic = "force-dynamic";

const AFTER_DAYS = 7;
const BY = "Geekdom (automatic)";

export async function GET(request: Request) {
  const secret = env(process.env.CRON_SECRET);
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const db = getAdminDb();
  const cutoff = Date.now() - AFTER_DAYS * 86_400_000;
  const snap = await db.collection(COLLECTIONS.applications).where("status", "==", "approved").get();
  const members = await db.collection(COLLECTIONS.members).get();
  const current = new Set(members.docs.filter((d) => ["active", "trialing", "past_due"].includes(d.data().status)).map((d) => String(d.data().email).toLowerCase()));

  let sent = 0;
  const skipped: Record<string, number> = {};
  const skip = (why: string) => (skipped[why] = (skipped[why] ?? 0) + 1);
  for (const doc of snap.docs) {
    const a = doc.data() as ApplicationDoc;
    const plan = planOf(a.plan);
    if (normalizeApplicationStatus(a.status) !== "approved" || approvedInAirtable(a.decisions)) { skip("approved in Airtable"); continue; }
    if (plan.id === "enterprise" || a.paidAt || a.comp) { skip("paid, complimentary or Enterprise"); continue; }
    if (a.paymentRemindedAt) { skip("already reminded"); continue; }
    if (!a.invitedAt || a.invitedAt.toMillis() > cutoff) { skip("link sent under a week ago, or never"); continue; }
    if (current.has(a.email.toLowerCase())) { skip("already a member"); continue; }
    if (!canCheckout(plan.id)) { skip("this copy can't take payment"); continue; }

    let checkoutUrl: string | null = null;
    try {
      checkoutUrl = (await createCheckoutSession({ email: a.email, name: a.name, applicationId: doc.id, plan: plan.id })).url ?? null;
    } catch (e) {
      console.error("[payment-reminders] checkout failed", doc.id, e);
    }
    if (!checkoutUrl) { skip("couldn't make a payment link"); continue; }

    const mail = paymentReminderEmail({ name: a.name, plan: plan.id, checkoutUrl });
    if (!(await sendSafely({ to: a.email, mail: mail }))) { skip("email didn't send"); continue; }
    const now = Timestamp.now();
    await doc.ref.update({
      paymentRemindedAt: now,
      invitedAt: now,
      decisions: FieldValue.arrayUnion({ stage: "staff", outcome: "reminded to pay (with a fresh payment link)", by: BY, at: now } satisfies ApplicationDecision),
    });
    await logActivity({ email: "automatic", name: BY }, { area: "applications", action: "reminded to pay", label: a.name, href: `/portal/admin/applications/${doc.id}` });
    sent++;
  }
  return NextResponse.json({ checked: snap.size, sent, skipped });
}
