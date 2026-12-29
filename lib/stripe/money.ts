import "server-only";

import { unstable_cache } from "next/cache";
import { cache } from "react";
import type Stripe from "stripe";
import { getStripe } from "@/lib/stripe/server";
import { isClubSubscription, isMovedSubscription, isSiteSubscription } from "@/lib/stripe/link";
import { env } from "@/lib/env";

/*
  THE CLUB'S MONEY, FROM STRIPE — the Overview's money row (MANAGEMENT ONLY;
  app/portal/admin/page.tsx). Stripe is the source, not the members docs:
  what's billed, what came in and what's owed are Stripe's facts.

  CLUB ONLY. The account also bills Coworks' other plans (Community
  Membership etc.), so every subscription goes through isClubSubscription —
  our prices, or Coworks' product named "Club Membership" — the same rule
  that links a member to their Stripe customer.

    · recurring   monthly recurring revenue: every active or past-due Club
                  subscription that's billing (not paused for a
                  complimentary period, not still waiting to start),
                  normalized to a month. Ones set to cancel still count
                  until they end, and are counted separately.
    · collected   Club invoices PAID in the last 30 days.
    · pastDue     Club subscriptions Stripe marks past due, what they owe,
                  and charges that FAILED in the last 30 days (attempted,
                  still unpaid — or paid only after a retry).

  Cached 5 minutes (one read pages through every subscription and a
  month's invoices); a failure THROWS so it isn't cached as the answer.
*/

export interface ClubMoney {
  /** Is this Stripe's sandbox (test keys)? The figures are then test data. */
  sandbox: boolean;
  recurringCents: number;
  paying: number;
  canceling: number;
  /** Billing set to start later (staff's "Start Club billing" on a date). */
  startingLater: number;
  /** Billing paused for a complimentary period. */
  paused: number;
  collectedCents: number;
  payments: number;
  pastDue: number;
  owedCents: number;
  failed30: number;
  /**
   * THE COWORKS MOVE (December 2026): every OTHER live subscription on the
   * account — Coworks' Community plans, passes, its mailbox, office rent.
   * What it bills a month, and whose it is (Stripe customer ids), so the
   * Overview can count members still on Coworks plans and payers not yet
   * in the Club, and Members can filter to them.
   */
  coworksCents: number;
  coworksCustomerIds: string[];
}

const DAY = 86_400;

/**
 * Cleared (updateTag) ONLY by what changes billing: a cold read is ~11
 * seconds on the live account. Admin saves call next/cache's refresh(), never
 * revalidatePath() on a portal page — that expires everything the page reads,
 * this included, and made a one-word staff note wait on Stripe.
 */
export const MONEY_TAG = "club-money";

/** A price's amount per month. */
function monthly(item: Stripe.SubscriptionItem): number {
  const unit = (item.price.unit_amount ?? 0) * (item.quantity ?? 1);
  const r = item.price.recurring;
  if (!r) return 0;
  const per = r.interval_count || 1;
  if (r.interval === "year") return unit / (12 * per);
  if (r.interval === "week") return (unit * 52) / (12 * per);
  if (r.interval === "day") return (unit * 365) / (12 * per);
  return unit / per;
}

const subIdOf = (inv: Stripe.Invoice): string | null => {
  const s = inv.parent?.subscription_details?.subscription;
  return typeof s === "string" ? s : (s?.id ?? null);
};

async function readClubMoney(): Promise<ClubMoney> {
  const stripe = getStripe();
  const names = new Map<string, string>();
  // Every product's name in one paged list (a few dozen) rather than one request per product.
  for await (const p of stripe.products.list({ limit: 100 })) names.set(p.id, p.name ?? "");
  async function nameProducts(subs: Stripe.Subscription[]) {
    for (const s of subs)
      for (const i of s.items.data) {
        const pid = typeof i.price.product === "string" ? i.price.product : i.price.product.id;
        if (!names.has(pid)) names.set(pid, (await stripe.products.retrieve(pid).catch(() => null))?.name ?? "");
      }
  }

  // Live subscriptions: three small lists rather than "all" (years of Coworks history).
  const live: Stripe.Subscription[] = [];
  for (const status of ["active", "past_due", "trialing"] as const)
    for await (const s of stripe.subscriptions.list({ status, limit: 100 })) live.push(s);
  await nameProducts(live);
  // The membership, and a mailbox billed on its own (lib/stripe/extras.ts) — both Club billing.
  const club = live.filter((s) => isClubSubscription(s, names) || s.metadata?.kind === "mailbox");
  const clubIds = new Set(club.map((s) => s.id));

  let recurringCents = 0;
  let paying = 0;
  let canceling = 0;
  let startingLater = 0;
  let paused = 0;
  let pastDue = 0;
  for (const s of club) {
    // A mailbox billed on its own is revenue, not a member.
    if (s.metadata?.kind === "mailbox") {
      if (!s.pause_collection && s.status !== "trialing") recurringCents += s.items.data.reduce((sum, i) => sum + monthly(i), 0);
      continue;
    }
    if (s.status === "trialing") {
      startingLater++;
      continue;
    }
    if (s.pause_collection) {
      paused++;
      continue;
    }
    paying++;
    if (s.cancel_at_period_end) canceling++;
    if (s.status === "past_due") pastDue++;
    recurringCents += s.items.data.reduce((sum, i) => sum + monthly(i), 0);
  }

  // Everything else that's live is Coworks' billing — what's left to move.
  // So is a Club plan COWORKS made ("Club Membership" it set up): it's Club
  // revenue above, and still to move here, until staff use "Move to Club
  // billing". A plan already moved is winding down — counted nowhere.
  let coworksCents = 0;
  const coworksCustomers = new Set<string>();
  for (const s of live) {
    if (isMovedSubscription(s)) continue;
    if (clubIds.has(s.id) && (isSiteSubscription(s) || s.metadata?.kind === "mailbox")) continue;
    coworksCustomers.add(typeof s.customer === "string" ? s.customer : s.customer.id);
    if (s.status !== "trialing" && !s.pause_collection) coworksCents += s.items.data.reduce((sum, i) => sum + monthly(i), 0);
  }

  // A month of invoices, for what came in and what failed. A paid invoice
  // whose subscription has since ended isn't in `club`: look it up once.
  const since = Math.floor(Date.now() / 1000) - 30 * DAY;
  // Live subscriptions are already known; one that has since ENDED is judged from
  // the invoice itself — our metadata, or a Club product on its lines — not a
  // lookup per invoice (that was ~300 calls on the live account).
  const liveIds = new Set(live.map((s) => s.id));
  const ours = [env(process.env.STRIPE_PRICE_SOLO), env(process.env.STRIPE_PRICE_TEAM), env(process.env.STRIPE_MEMBERSHIP_PRICE_ID)].filter(Boolean) as string[];
  function isClubInvoice(inv: Stripe.Invoice): boolean {
    const id = subIdOf(inv);
    if (!id) return false;
    if (clubIds.has(id)) return true;
    if (liveIds.has(id)) return false;
    const meta = inv.parent?.subscription_details?.metadata;
    if (meta?.plan || meta?.kind === "mailbox") return true;
    return (inv.lines?.data ?? []).some((l) => {
      const d = l.pricing?.price_details;
      const pid = typeof d?.product === "string" ? d.product : null;
      const price = typeof d?.price === "string" ? d.price : null;
      return Boolean((price && ours.includes(price)) || (pid && /club membership/i.test(names.get(pid) ?? "")));
    });
  }

  let collectedCents = 0;
  let payments = 0;
  let failed30 = 0;
  for await (const inv of stripe.invoices.list({ created: { gte: since }, limit: 100 })) {
    if (inv.status === "draft" || !isClubInvoice(inv)) continue;
    if (inv.status === "paid" && inv.amount_paid > 0) {
      collectedCents += inv.amount_paid;
      payments++;
    }
    // A charge that failed: attempted and still unpaid, or paid only on a retry.
    if ((inv.attempted && inv.status === "open") || (inv.attempt_count ?? 0) > 1) failed30++;
  }

  // What's owed now — every open Club invoice, whenever it was issued.
  let owedCents = 0;
  for await (const inv of stripe.invoices.list({ status: "open", limit: 100 }))
    if (inv.amount_due > 0 && clubIds.has(subIdOf(inv) ?? "")) owedCents += inv.amount_due;

  return {
    sandbox: (env(process.env.STRIPE_SECRET_KEY) ?? "").startsWith("sk_test_"),
    recurringCents: Math.round(recurringCents),
    paying,
    canceling,
    startingLater,
    paused,
    collectedCents,
    payments,
    pastDue,
    owedCents,
    failed30,
    coworksCents: Math.round(coworksCents),
    coworksCustomerIds: [...coworksCustomers],
  };
}

/** Null when Stripe isn't connected on this copy of the site. Throws if Stripe can't be read. */
// React's cache(): the Overview's money row and Coworks panel share ONE read per request
// (two cold reads at once each paged the whole account).
export const getClubMoney = cache(async (): Promise<ClubMoney | null> => {
  const key = env(process.env.STRIPE_SECRET_KEY);
  if (!key) return null;
  // Keyed by account mode, so a sandbox figure is never served as a live one.
  return unstable_cache(readClubMoney, ["club-money:v4", key.startsWith("sk_test_") ? "test" : "live"], { revalidate: 300, tags: [MONEY_TAG] })();
});

export const dollars = (cents: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: cents % 100 ? 2 : 0 }).format(cents / 100);
