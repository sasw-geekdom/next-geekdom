import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS, type MemberDoc } from "@/lib/firebase/collections";
import { env } from "@/lib/env";
import { compDate } from "@/lib/perks";
import { afterComp, tryScheduleAfterComp } from "@/lib/stripe/after-comp";
import { sendSafely } from "@/lib/email/resend";
import { compEndingEmail } from "@/lib/email/member-templates";

/*
  THE COMPLIMENTARY-ENDING REMINDER — a daily scheduled job (vercel.json
  `crons`, 9 AM Central). Finds every member whose complimentary period
  (a perk tag — lib/perks.ts) ends in the next 30 days and who hasn't been
  reminded, and emails them once (`comp.remindedAt`):
    · billing is set to start then (lib/stripe/after-comp.ts), or was
      paused → the date, the amount and the card
    · no card, or one that will have expired → "add a card"
    · nothing automatic applies (Enterprise, a Coworks plan) → the Club
      team will be in touch
    · they've already canceled → nothing
  Stripe unreadable → no email today; tomorrow's run tries again. It used to
  say "add a card" to people who had one.

  FIRST it schedules billing for anyone who finished the welcome flow and
  doesn't have it yet: the catch-all behind the card form.

  Vercel calls it with `Authorization: Bearer $CRON_SECRET`. Without the
  secret set, it refuses — fails closed, so nobody can trigger mail.
  One range query on `comp.until` (an ISO string), no composite index.
*/

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const secret = env(process.env.CRON_SECRET);
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const now = new Date();
  const in30 = new Date(now.getTime() + 30 * 86_400_000);
  const snap = await getAdminDb()
    .collection(COLLECTIONS.members)
    .where("comp.until", ">", now.toISOString())
    .get();

  let scheduled = 0;
  let sent = 0;
  let skipped = 0;
  let failed = 0;
  for (const doc of snap.docs) {
    let m = doc.data() as MemberDoc;
    if (m.onboarding?.welcomedAt && (await tryScheduleAfterComp(doc.id))) {
      scheduled++;
      m = (await doc.ref.get()).data() as MemberDoc;
    }
    const c = m.comp;
    if (!c?.until || c.until > in30.toISOString() || c.remindedAt || !m.email || !["active", "trialing", "past_due"].includes(m.status)) {
      skipped++;
      continue;
    }
    const next = await afterComp(m).catch((e) => {
      console.error("[comp-reminders] couldn't read billing for", doc.id, e instanceof Error ? e.message : e);
      return null;
    });
    if (!next) {
      failed++;
      continue;
    }
    if (next.kind === "leaving") {
      skipped++;
      continue;
    }
    const mail = compEndingEmail({ name: m.name, label: c.label, endDate: compDate(c.until), next });
    const ok = await sendSafely({ to: m.email, mail: mail });
    if (ok) {
      await doc.ref.set({ comp: { remindedAt: now.toISOString() } }, { merge: true });
      sent++;
    }
  }
  return NextResponse.json({ checked: snap.size, scheduled, sent, skipped, failed });
}
