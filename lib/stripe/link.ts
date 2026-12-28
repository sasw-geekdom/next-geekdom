import "server-only";

import type Stripe from "stripe";
import { Timestamp } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { getStripe, periodEnd, toMemberStatus } from "@/lib/stripe/server";
import { env } from "@/lib/env";
import { idempotencyKey } from "@/lib/stripe/idempotency";

/*
  LINKING A MEMBER TO THEIR STRIPE CUSTOMER — so the portal shows the card
  and payment history Geekdom already has for them (most current members
  paid through Coworks, which billed on Geekdom's own Stripe account).

  BY EMAIL, BEST FIRST. People have SEVERAL customers under one email
  (Coworks created them repeatedly — 37 of 42 matched people had more than
  one), so: one with an active subscription, else one with a card that
  hasn't expired, else the newest.

  A linked CLUB subscription (our prices, or a product named "Club
  Membership" — Coworks' own Club plan) is recorded as the member's, so the
  webhook and billing drawer treat it as their membership. Any other
  active subscription (Coworks' "Community Membership" etc.) is NOT — staff
  move those over ("Start Club billing"), so nobody is billed twice.

  READ-ONLY on Stripe. Writes only the member record. Staff can also link
  by hand when the emails differ (lib/admin/stripe-actions.ts).
*/

const ACTIVE = new Set(["active", "trialing", "past_due"]);

/**
 * A Coworks plan already MOVED to the site's own Club billing ("Move to Club
 * billing", lib/admin/stripe-actions.ts): it runs out its paid period and
 * ends, and it is nobody's membership any more — never the Club, never
 * "still on Coworks", and the webhook ignores it (no "set to end" or
 * "has ended" email to a member who is staying).
 */
export function isMovedSubscription(sub: Stripe.Subscription): boolean {
  return Boolean(sub.metadata?.geekdom_moved_to);
}

/** Made by THIS site — checkout, "Start Club billing", the move, Enterprise: they stamp the plan, or use our prices. */
export function isSiteSubscription(sub: Stripe.Subscription): boolean {
  if (sub.metadata?.plan === "solo" || sub.metadata?.plan === "team" || sub.metadata?.plan === "enterprise") return true;
  const ours = [env(process.env.STRIPE_PRICE_SOLO), env(process.env.STRIPE_PRICE_TEAM), env(process.env.STRIPE_MEMBERSHIP_PRICE_ID)].filter(Boolean);
  return sub.items.data.some((i) => ours.includes(i.price.id));
}

export function isClubSubscription(sub: Stripe.Subscription, productNames: Map<string, string>): boolean {
  // A MAILBOX-ONLY subscription (lib/stripe/extras.ts) is an add-on, never the membership.
  if (sub.metadata?.kind === "mailbox") return false;
  if (isMovedSubscription(sub)) return false;
  // Ours, made by this site: checkout, "Start Club billing", Enterprise billing — all stamp the plan.
  if (sub.metadata?.plan === "solo" || sub.metadata?.plan === "team" || sub.metadata?.plan === "enterprise") return true;
  const ours = [env(process.env.STRIPE_PRICE_SOLO), env(process.env.STRIPE_PRICE_TEAM), env(process.env.STRIPE_MEMBERSHIP_PRICE_ID)].filter(Boolean);
  return sub.items.data.some((i) => {
    if (ours.includes(i.price.id)) return true;
    const pid = typeof i.price.product === "string" ? i.price.product : i.price.product.id;
    return /club membership/i.test(productNames.get(pid) ?? "");
  });
}

/**
 * The CLUB's line on a subscription. A Coworks plan can list its mailbox
 * first, and reading "the first item" told one member the Club was $20.
 */
export async function clubItemOf(sub: Stripe.Subscription): Promise<Stripe.SubscriptionItem | undefined> {
  const items = sub.items.data;
  if (items.length < 2) return items[0];
  const mailbox = env(process.env.STRIPE_PRICE_MAILBOX);
  const names = await productNamesFor([sub]);
  const name = (i: Stripe.SubscriptionItem) => names.get(typeof i.price.product === "string" ? i.price.product : i.price.product.id) ?? "";
  return items.find((i) => /club membership/i.test(name(i))) ?? items.find((i) => i.price.id !== mailbox && !/mailbox/i.test(name(i))) ?? items[0];
}

async function productNamesFor(subs: Stripe.Subscription[]): Promise<Map<string, string>> {
  const names = new Map<string, string>();
  for (const s of subs)
    for (const i of s.items.data) {
      const pid = typeof i.price.product === "string" ? i.price.product : i.price.product.id;
      if (!names.has(pid)) names.set(pid, (await getStripe().products.retrieve(pid).catch(() => ({ name: "" }))).name ?? "");
    }
  return names;
}

/**
 * A CLUB PLAN COWORKS STILL RUNS (December 2026 — Geekdom: members use the
 * portal from launch, but billing stays in Coworks until staff move each
 * member, mid-January). A "Club Membership" subscription Coworks made and
 * nobody has moved yet: the site mirrors it on the member's record but
 * never emails about it, never cuts access over it, and never lets anyone
 * here pay, cancel or keep it — Coworks runs it. "Move to Club billing"
 * marks it moved (isMovedSubscription), and from then the site's own
 * subscription and emails take over.
 */
export async function isCoworksClubSubscription(sub: Stripe.Subscription): Promise<boolean> {
  if (sub.metadata?.kind === "mailbox" || isMovedSubscription(sub) || isSiteSubscription(sub)) return false;
  return isClubSubscriptionLive(sub);
}

/*
  ENDED HERE, OR BY COWORKS? Management can still cancel (or keep) a Club plan
  Coworks runs — it's a subscription in Geekdom's own Stripe account. That IS
  a decision, so the member is emailed and access ends, unlike a plan that
  lapses on Coworks' side. The mark goes on the subscription itself, in the
  same call, so the webhook can't read one without the other:
    geekdom_canceled_here — "now", or the period end it was set to end at
    geekdom_kept_here     — when it was last undone from here
*/
export const CANCELED_HERE = "geekdom_canceled_here";
export const KEPT_HERE = "geekdom_kept_here";

/**
 * Was this plan's ending decided HERE? A mark goes stale if Coworks later
 * reverses the cancellation and bills on: only a plan still set to end, or
 * one that ended when the mark said it would (a day's slack), counts.
 */
export function isCanceledHere(sub: Stripe.Subscription): boolean {
  const mark = sub.metadata?.[CANCELED_HERE];
  if (!mark) return false;
  if (sub.status !== "canceled") return sub.cancel_at_period_end;
  return mark === "now" || (sub.ended_at ?? Infinity) <= Number(mark) + 86_400;
}

/** The Coworks-run Club plan an invoice bills for, if it bills for one. */
export async function isCoworksClubInvoice(inv: Stripe.Invoice): Promise<boolean> {
  const subId = invoiceSubscriptionId(inv);
  if (!subId) return false;
  const sub = await getStripe().subscriptions.retrieve(subId).catch(() => null);
  return Boolean(sub && (await isCoworksClubSubscription(sub)));
}

/**
 * Can THIS SITE collect this invoice — "Pay now", or paying what's owed with
 * a new card? The Club's own invoices only: never another Coworks plan's,
 * and never a Club plan Coworks still runs (Coworks collects those).
 */
export async function isPayableHere(inv: Stripe.Invoice, member: { stripeSubscriptionId?: string | null; mailbox?: { subscriptionId?: string } | null }): Promise<boolean> {
  return (await isClubInvoice(inv, member)) && !(await isCoworksClubInvoice(inv));
}

/** isClubSubscription, looking up the product names it needs (one read per product). */
export async function isClubSubscriptionLive(sub: Stripe.Subscription): Promise<boolean> {
  if (sub.metadata?.kind === "mailbox") return false;
  if (isClubSubscription(sub, new Map())) return true; // ours by metadata or price — no reads needed
  return isClubSubscription(sub, await productNamesFor([sub]));
}

export interface CustomerSummary {
  id: string;
  created: number;
  /** An active subscription that's the Club, if any. */
  club: Stripe.Subscription | null;
  /** Any active subscription at all (Coworks' Community Membership counts). */
  activeOther: string[];
  validCard: boolean;
}

/** Everything that decides which customer is "theirs". */
export async function summarize(c: Stripe.Customer): Promise<CustomerSummary> {
  const stripe = getStripe();
  const [subs, cards] = await Promise.all([
    stripe.subscriptions.list({ customer: c.id, status: "all", limit: 20 }),
    stripe.paymentMethods.list({ customer: c.id, type: "card", limit: 10 }),
  ]);
  const active = subs.data.filter((s) => ACTIVE.has(s.status));
  const names = await productNamesFor(active);
  const club = active.find((s) => isClubSubscription(s, names)) ?? null;
  const now = new Date();
  const validCard = cards.data.some((pm) => pm.card && new Date(Date.UTC(pm.card.exp_year, pm.card.exp_month, 1)) > now);
  const activeOther = active
    .filter((s) => s !== club)
    .map((s) => s.items.data.map((i) => names.get(typeof i.price.product === "string" ? i.price.product : i.price.product.id) || "a subscription").join(" + "));
  return { id: c.id, created: c.created, club, activeOther, validCard };
}

/** The best customer for an email, or null. */
export async function findBestCustomer(email: string): Promise<CustomerSummary | null> {
  const list = await getStripe().customers.list({ email: email.trim().toLowerCase(), limit: 10 });
  if (!list.data.length) return null;
  const all = await Promise.all(list.data.map(summarize));
  const score = (s: CustomerSummary) => (s.club ? 4 : 0) + (s.activeOther.length ? 2 : 0) + (s.validCard ? 1 : 0);
  return all.sort((a, b) => score(b) - score(a) || b.created - a.created)[0];
}

/** Write the link onto the member: the customer, and a Club subscription if there is one. */
export async function linkMember(memberId: string, s: CustomerSummary) {
  const record: Record<string, unknown> = { stripeCustomerId: s.id, updatedAt: Timestamp.now() };
  if (s.club) {
    const end = periodEnd(s.club);
    Object.assign(record, {
      stripeSubscriptionId: s.club.id,
      status: toMemberStatus(s.club.status),
      currentPeriodEnd: end ? Timestamp.fromDate(end) : null,
      cancelAtPeriodEnd: s.club.cancel_at_period_end,
    });
  }
  await getAdminDb().collection(COLLECTIONS.members).doc(memberId).set(record, { merge: true });
}

/**
 * THE MEMBER'S STRIPE CUSTOMER — found before it's ever made (December 2026,
 * from the next-angels review). Most people on Geekdom's account are already
 * Coworks customers, so a bare `customers.create` gave them a second one,
 * with their card and history on the first. Looks in Stripe by email (the
 * same best-match as the welcome flow's auto-link) and links that one; only
 * a total miss creates a customer, under an idempotency key so two requests
 * at once make one.
 */
export async function customerForMember(member: { id: string; email: string; name?: string | null }): Promise<string> {
  const best = await findBestCustomer(member.email);
  if (best) {
    await linkMember(member.id, best);
    return best.id;
  }
  const email = member.email.trim().toLowerCase();
  const create = (again: string | null) =>
    getStripe().customers.create(
      { email, name: member.name ?? undefined, metadata: { app: "next-geekdom", memberId: member.id } },
      { idempotencyKey: idempotencyKey("customer", [member.id, email, member.name ?? null, ...(again ? [again] : [])]) },
    );
  let c = await create(null);
  // A repeated key replays the FIRST answer for a day, even if that customer
  // has been deleted since — and then no card could be saved. Make a new one.
  for (let i = 0; i < 5 && (await getStripe().customers.retrieve(c.id)).deleted; i++) c = await create(c.id);
  await getAdminDb().collection(COLLECTIONS.members).doc(member.id).set({ stripeCustomerId: c.id, updatedAt: Timestamp.now() }, { merge: true });
  return c.id;
}

/**
 * Link a member by their email if they aren't linked yet. Quiet: returns
 * what it found (for the welcome step's wording), never throws.
 */
export async function autoLink(member: { id: string; email: string; stripeCustomerId: string | null }): Promise<CustomerSummary | null> {
  if (member.stripeCustomerId || !env(process.env.STRIPE_SECRET_KEY)) return null;
  try {
    const best = await findBestCustomer(member.email);
    if (best) await linkMember(member.id, best);
    return best;
  } catch (e) {
    console.error("[stripe] auto-link failed", e);
    return null;
  }
}

/** The subscription an invoice bills for, if any. */
export const invoiceSubscriptionId = (inv: Stripe.Invoice): string | null => {
  const s = inv.parent?.subscription_details?.subscription;
  return (typeof s === "string" ? s : s?.id) ?? null;
};

/**
 * IS THIS INVOICE THE CLUB'S — the membership, our mailbox, or our one-off?
 * Geekdom's Stripe account also bills Coworks' plans on the SAME customers,
 * so anything that pays or receipts an invoice asks this first: a member
 * paying or updating their card in our portal never pays a Coworks invoice,
 * and the webhook never sends a Club receipt for a Coworks charge.
 */
export async function isClubInvoice(inv: Stripe.Invoice, member: { stripeSubscriptionId?: string | null; mailbox?: { subscriptionId?: string } | null }): Promise<boolean> {
  if (inv.metadata?.kind === "one_off") return true;
  if (inv.parent?.subscription_details?.metadata?.kind === "mailbox") return true;
  const subId = invoiceSubscriptionId(inv);
  if (!subId) return false; // a Coworks one-off (a day pass, a room) — not ours
  if (subId === member.stripeSubscriptionId || subId === member.mailbox?.subscriptionId) return true;
  return isClubSubscriptionLive(await getStripe().subscriptions.retrieve(subId));
}
