import "server-only";

import { Timestamp } from "firebase-admin/firestore";
import type Stripe from "stripe";
import { logActivity } from "@/lib/admin/activity";
import { env } from "@/lib/env";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS, type MemberDoc } from "@/lib/firebase/collections";
import { planOf } from "@/lib/membership";
import { compActive, compDate, type CompPeriod } from "@/lib/perks";
import { cardExpired } from "@/lib/portal/card-rule";
import { getBilling, stripeConfigured } from "@/lib/stripe/billing";
import { idempotencyKey, liveSubscription } from "@/lib/stripe/idempotency";
import { summarize } from "@/lib/stripe/link";
import { getStripe, periodEnd, stripeViewOnly, toMemberStatus } from "@/lib/stripe/server";
import { syncTeamStatus } from "@/lib/team";

/*
  BILLING AFTER A COMPLIMENTARY PERIOD, SET UP AHEAD (December 28, 2026).

  A complimentary member keeps a card on file (lib/portal/card-rule.ts), and
  Geekdom wants payments to run themselves. So once they've saved or
  confirmed that card, their Club subscription is created with Stripe's
  `trial_end` on the day the free period ends: nothing is charged before it,
  and nobody has to remember to start it.

  Three callers, one function, safe to repeat:
    · finishCardUpdate — they saved a card
    · finishWelcome    — they confirmed the card Stripe already had
    · the daily comp-reminders job — anything the first two couldn't do (a
      free period past Stripe's two-year limit, Stripe down for a minute),
      only for members who've finished the welcome flow: a card Coworks saved
      years ago isn't one they've agreed to use here.

  NEVER for: no end date, a teammate (the owner pays), Enterprise (its terms
  are agreed by hand), someone who already has a Club plan, someone paying
  for a Coworks plan (staff end that first, so nobody pays twice), or
  someone whose scheduled billing was canceled during this same period.
*/

/** Stripe refuses a start more than two years out; a day's slack. */
const MAX_AHEAD = 729 * 86_400_000;
const LIVE = ["active", "trialing", "past_due", "unpaid", "paused", "incomplete"];
const CURRENT = ["active", "trialing", "past_due"];

const endsAt = (sub: Stripe.Subscription) => (sub.status === "trialing" && sub.trial_end ? sub.trial_end * 1000 : null);

/** Is this the subscription set to start when that free period ends? */
export const startsAfter = (sub: Stripe.Subscription, comp: Pick<CompPeriod, "until">): boolean =>
  Boolean(comp.until && Math.abs((endsAt(sub) ?? 0) - Date.parse(comp.until)) < 60_000);

/** Schedule it if it should be. Returns the start date when it's newly scheduled, else null. Throws if Stripe fails. */
export async function scheduleAfterComp(memberId: string): Promise<string | null> {
  if (!stripeConfigured() || stripeViewOnly()) return null;
  const ref = getAdminDb().collection(COLLECTIONS.members).doc(memberId);
  const m = (await ref.get()).data() as MemberDoc | undefined;
  if (!m || m.teamOwnerId || !m.stripeCustomerId || !CURRENT.includes(m.status) || !compActive(m.comp) || !m.comp.until) return null;
  const ahead = Date.parse(m.comp.until) - Date.now();
  if (ahead < 3_600_000 || ahead > MAX_AHEAD) return null;
  const plan = planOf(m.plan);
  const price = plan.id === "team" ? env(process.env.STRIPE_PRICE_TEAM) : plan.id === "solo" ? env(process.env.STRIPE_PRICE_SOLO) : undefined;
  if (!price) return null;

  const stripe = getStripe();
  if (m.stripeSubscriptionId) {
    const old = await stripe.subscriptions.retrieve(m.stripeSubscriptionId);
    // Live, or canceled since the free period began: that was someone's decision.
    if (LIVE.includes(old.status) || (old.ended_at ?? 0) * 1000 >= Date.parse(m.comp.since)) return null;
  }
  const customer = await stripe.customers.retrieve(m.stripeCustomerId, { expand: ["invoice_settings.default_payment_method"] });
  if (customer.deleted) return null;
  const s = await summarize(customer);
  if (s.club || s.activeOther.length) return null;

  // The card they were shown: the customer's default, else the only one saved.
  const chosen = customer.invoice_settings?.default_payment_method as Stripe.PaymentMethod | null;
  const pm = chosen ?? (await stripe.paymentMethods.list({ customer: customer.id, type: "card", limit: 1 })).data[0];
  if (!pm?.card || cardExpired(`${pm.card.exp_month}/${pm.card.exp_year % 100}`, new Date())) return null;
  if (!chosen) await stripe.customers.update(customer.id, { invoice_settings: { default_payment_method: pm.id } });

  // No card on the subscription itself: it charges the customer's default, so
  // the same request always has the same parameters and the key below holds.
  const trialEnd = Math.floor(Date.parse(m.comp.until) / 1000);
  const sub = await liveSubscription(
    await stripe.subscriptions.create(
      { customer: customer.id, items: [{ price }], trial_end: trialEnd, metadata: { plan: plan.id, memberId, startedBy: "after-complimentary" } },
      { idempotencyKey: idempotencyKey("after-comp", [memberId, customer.id, price, m.comp.since, trialEnd]) },
    ),
  );
  const end = periodEnd(sub);
  const status = toMemberStatus(sub.status);
  // Two requests at once get the same subscription; only the first one logs it.
  const first = await getAdminDb().runTransaction(async (tx) => {
    const now = (await tx.get(ref)).data() as MemberDoc | undefined;
    if (now?.stripeSubscriptionId === sub.id) return false;
    tx.set(ref, { stripeSubscriptionId: sub.id, status, currentPeriodEnd: end ? Timestamp.fromDate(end) : null, cancelAtPeriodEnd: false, updatedAt: Timestamp.now() }, { merge: true });
    return true;
  });
  if (!first) return null;
  await syncTeamStatus(memberId, status);
  const when = compDate(m.comp.until);
  await logActivity({ email: m.email, name: m.name }, { area: "members", action: `has Club billing set to start ${when}, when their complimentary membership ends —`, label: m.name, href: "/portal/admin/members" });
  return when;
}

/** The same, for callers whose own work is already done: a failure is logged, and the daily job tries again. */
export async function tryScheduleAfterComp(memberId: string): Promise<string | null> {
  try {
    return await scheduleAfterComp(memberId);
  } catch (e) {
    console.error("[after-comp] couldn't schedule billing for", memberId, e instanceof Error ? e.message : e);
    return null;
  }
}

/** What happens to this member's billing when their free period ends — what the reminder email says. */
export type AfterComp =
  | { kind: "billing"; amount: string; card: string }
  /** No card, or one that will have expired by then. */
  | { kind: "no_card" }
  /** They've already set the membership to end. */
  | { kind: "leaving" }
  /** Nothing automatic applies (Enterprise, a Coworks plan): the Club team sorts it out with them. */
  | { kind: "team" };

/** Throws when Stripe can't be read: not knowing is never "add a card". */
export async function afterComp(m: MemberDoc): Promise<AfterComp> {
  if (!m.comp?.until) return { kind: "team" };
  if (m.teamOwnerId) return { kind: "team" };
  if (!m.stripeCustomerId) return { kind: planOf(m.plan).id === "enterprise" ? "team" : "no_card" };
  const billing = await getBilling(m);
  if (!billing) throw new Error("no billing found for a linked customer");
  if (billing.state === "canceling") return { kind: "leaving" };
  const sub = m.stripeSubscriptionId ? await getStripe().subscriptions.retrieve(m.stripeSubscriptionId) : null;
  const automatic = Boolean(sub && LIVE.includes(sub.status) && (sub.pause_collection || startsAfter(sub, m.comp)));
  if (!billing.card || cardExpired(billing.card.exp, new Date(m.comp.until))) return { kind: "no_card" };
  // The next bill's real total when Stripe has one; the plan's price while it's paused.
  const amount = billing.upcoming?.amount || billing.amount;
  return automatic && amount ? { kind: "billing", amount, card: `${billing.card.brand} •••• ${billing.card.last4}` } : { kind: "team" };
}

/** Notice before the first charge when Management ends a free period early. */
const NOTICE_DAYS = 7;

/**
 * A free period ended EARLY (its tag came off) with billing already scheduled
 * for its old end date. Bring the start forward, but never to today: they were
 * told a date, so they get a week and an email. Null when nothing was scheduled.
 */
export async function bringForward(m: MemberDoc, comp: CompPeriod): Promise<{ date: string; amount: string; card: string } | null> {
  if (!m.stripeSubscriptionId || !stripeConfigured()) return null;
  const stripe = getStripe();
  const sub = await stripe.subscriptions.retrieve(m.stripeSubscriptionId);
  if (!startsAfter(sub, comp) || sub.cancel_at_period_end) return null;
  const start = Math.min(sub.trial_end!, Math.floor(Date.now() / 1000) + NOTICE_DAYS * 86_400);
  if (start < sub.trial_end!) await stripe.subscriptions.update(sub.id, { trial_end: start, proration_behavior: "none" });
  const billing = await getBilling(m).catch(() => null);
  return {
    date: compDate(new Date(start * 1000).toISOString()),
    amount: billing?.upcoming?.amount || billing?.amount || "",
    card: billing?.card ? `${billing.card.brand} •••• ${billing.card.last4}` : "your card on file",
  };
}
