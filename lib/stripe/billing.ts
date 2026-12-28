import "server-only";

import type Stripe from "stripe";
import { getStripe, stripeViewOnly } from "@/lib/stripe/server";
import { env } from "@/lib/env";
import type { MemberDoc } from "@/lib/firebase/collections";
import { clubItemOf, invoiceSubscriptionId, isCanceledHere, isCoworksClubSubscription } from "@/lib/stripe/link";

/*
  A MEMBER'S BILLING, READ FROM STRIPE — what the portal's billing panel and
  drawer show (components/portal/billing-live.tsx). Plain, serializable
  shapes only: this crosses into a client component.

  Read on every visit, uncached: it's one member's money, and a stale
  "past due" after they've paid would be worse than a slower page.

  Stripe is the source of truth for the card, the invoices and what's owed;
  the members doc mirrors status and dates (the webhook keeps it in step).
*/

export interface BillingCard {
  brand: string; // "Visa"
  last4: string;
  exp: string; // "08/28"
}

export interface BillingInvoice {
  id: string;
  number: string;
  date: string; // ISO
  amount: string; // "$100"
  status: "paid" | "open" | "void" | "uncollectible" | "draft";
  /** The start of the month it bills for (its first line's period) — what the row is named by. ISO. */
  periodStart: string;
  /** Stripe's PDF of the invoice. */
  pdf: string | null;
  /** Stripe's hosted invoice page — the receipt once paid. */
  hosted: string | null;
  /** NOT the membership: a one-off invoice's description, or "Mailbox" (lib/stripe/extras.ts). Null for the membership's own bills. */
  label: string | null;
  /** A bill for ANOTHER plan on Geekdom's account — a Coworks plan ("Community + Mailbox") — never shown as the Club. Null for the Club's own. */
  otherPlan: string | null;
}

export interface BillingView {
  /** "active" | "past_due" | "canceling" (cancel at period end) | "canceled" | "none". */
  state: "active" | "past_due" | "canceling" | "canceled" | "none";
  /** "$100/month", the Club's own price: no add-ons, no discounts. What they really pay is on the invoices. */
  price: string;
  amount: string;
  /** When the next charge is (or when it ends, if canceling). ISO. */
  periodEnd: string | null;
  card: BillingCard | null;
  /** The newest 24 (two years of monthly bills); the drawer shows the latest few and folds the rest. */
  invoices: BillingInvoice[];
  /** Stripe has invoices older than these 24. */
  olderInvoices: boolean;
  /** What's owed right now, if anything. */
  open: { id: string; amount: string } | null;
  /**
   * The NEXT bill, before it exists — Stripe's invoice preview: when the card
   * is charged, how much, and the period it covers. "resumes" is a
   * complimentary member whose paused billing starts again on `date`. Null
   * when nothing is coming (canceling, canceled, no subscription, or paused
   * with no end).
   */
  upcoming: { kind: "renewal" | "resumes"; date: string; amount: string; periodStart: string; periodEnd: string | null } | null;
  /** Billing is view-only on this copy (STRIPE_VIEW_ONLY): show it, offer nothing that changes it. */
  viewOnly: boolean;
  /**
   * The membership is a Club plan COWORKS STILL RUNS (lib/stripe/link.ts):
   * shown in full, the card can be updated, but nothing here pays, cancels
   * or keeps it — the panel points to club@. False once staff move them.
   */
  coworks: boolean;
  /** Set to end from this site, so the member can undo it here — even on a plan Coworks runs. */
  canUndo: boolean;
}

/** Is Stripe connected on this copy of the site? */
export const stripeConfigured = () =>
  // View-only (lib/stripe/server.ts) reads without a card form, so it needs no publishable key.
  Boolean(env(process.env.STRIPE_SECRET_KEY) && (env(process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY) || stripeViewOnly()));

const money = (cents: number | null | undefined, currency = "usd") =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: currency.toUpperCase(), minimumFractionDigits: (cents ?? 0) % 100 ? 2 : 0 }).format((cents ?? 0) / 100);

const BRANDS: Record<string, string> = { visa: "Visa", mastercard: "Mastercard", amex: "Amex", discover: "Discover", diners: "Diners", jcb: "JCB", unionpay: "UnionPay" };

export function cardOf(pm: Stripe.PaymentMethod | string | null | undefined): BillingCard | null {
  if (!pm || typeof pm === "string" || !pm.card) return null;
  const c = pm.card;
  return { brand: BRANDS[c.brand] ?? c.brand, last4: c.last4, exp: `${String(c.exp_month).padStart(2, "0")}/${String(c.exp_year).slice(-2)}` };
}

/** The card a subscription charges: its own default, else the customer's. */
async function defaultCard(customerId: string, sub: Stripe.Subscription | null): Promise<BillingCard | null> {
  const fromSub = cardOf(sub?.default_payment_method as Stripe.PaymentMethod | string | null);
  if (fromSub) return fromSub;
  const customer = await getStripe().customers.retrieve(customerId, { expand: ["invoice_settings.default_payment_method"] });
  if (customer.deleted) return null;
  const fromCustomer = cardOf(customer.invoice_settings?.default_payment_method as Stripe.PaymentMethod | string | null);
  if (fromCustomer) return fromCustomer;
  // Checkout saves the card on the customer without always making it the default.
  const pms = await getStripe().paymentMethods.list({ customer: customerId, type: "card", limit: 1 });
  return cardOf(pms.data[0]);
}

/**
 * The plan an invoice bills for when it ISN'T the Club: a subscription other
 * than the member's own, with none of our markers — in practice a Coworks
 * plan. Named from its lines ("1 × Community (at $100.00 / month)" →
 * "Community"). Null for the Club's bills, our mailbox and one-offs.
 */
function otherPlanOf(i: Stripe.Invoice, clubSubId: string | null): string | null {
  if (i.metadata?.kind === "one_off" || i.parent?.subscription_details?.metadata?.kind === "mailbox") return null;
  const sub = i.parent?.subscription_details?.subscription;
  const subId = typeof sub === "string" ? sub : (sub?.id ?? null);
  if (subId && subId === clubSubId) return null;
  if (i.parent?.subscription_details?.metadata?.plan) return null; // ours, by metadata
  const names = (i.lines?.data ?? []).map((l) => (l.description ?? "").replace(/^\d+\s*×\s*/, "").replace(/\s*\(at .*\)$/, "").trim()).filter(Boolean);
  if (names.some((n) => /club membership/i.test(n))) return null; // Coworks' own Club plan is the Club
  return names.length ? [...new Set(names)].join(" + ") : "Another plan";
}

export async function getBilling(member: Pick<MemberDoc, "stripeCustomerId" | "stripeSubscriptionId">): Promise<BillingView | null> {
  if (!member.stripeCustomerId || !stripeConfigured()) return null;
  try {
    return await readBilling(member as { stripeCustomerId: string; stripeSubscriptionId?: string | null });
  } catch (e) {
    // Linked on the live Stripe account but read here with test keys (or the
    // reverse): the customer doesn't exist on THIS account. Show no billing
    // rather than an error page.
    if ((e as { code?: string }).code === "resource_missing") return null;
    throw e;
  }
}

async function readBilling(member: { stripeCustomerId: string; stripeSubscriptionId?: string | null }): Promise<BillingView> {
  const stripe = getStripe();
  const sub = member.stripeSubscriptionId
    ? await stripe.subscriptions.retrieve(member.stripeSubscriptionId, { expand: ["default_payment_method"] }).catch(() => null)
    : null;

  // The CLUB's own price — never an add-on's, whichever Coworks listed first.
  const item = sub ? await clubItemOf(sub) : undefined;
  const unit = item?.price.unit_amount ?? null;
  const currency = item?.price.currency ?? "usd";
  const interval = item?.price.recurring?.interval ?? "month";

  const iso = (t: number) => new Date(t * 1000).toISOString();
  const coming = Boolean(sub && !sub.cancel_at_period_end && sub.status !== "canceled" && sub.status !== "incomplete_expired");
  const [card, list, preview] = await Promise.all([
    defaultCard(member.stripeCustomerId, sub),
    stripe.invoices.list({ customer: member.stripeCustomerId, limit: 24 }),
    // Paused billing has no next invoice to preview; it's described from resumes_at below.
    coming && !sub!.pause_collection
      ? stripe.invoices.createPreview({ customer: member.stripeCustomerId, subscription: sub!.id }).catch(() => null)
      : Promise.resolve(null),
  ]);

  const invoices: BillingInvoice[] = list.data
    // Nor the $0 invoice Stripe makes when billing is set to start later: it read as "Last payment $0".
    .filter((i) => i.status !== "draft" && !(i.total === 0 && i.billing_reason === "subscription_create"))
    .map((i) => ({
      id: i.id ?? "",
      number: i.number ?? "",
      date: new Date((i.status_transitions?.paid_at ?? i.created) * 1000).toISOString(),
      amount: money(i.status === "paid" ? i.amount_paid : i.amount_due, i.currency),
      status: (i.status ?? "open") as BillingInvoice["status"],
      periodStart: iso(i.lines?.data[0]?.period?.start ?? i.created),
      label: i.metadata?.kind === "one_off" ? i.description || "Invoice" : i.parent?.subscription_details?.metadata?.kind === "mailbox" ? "Mailbox" : null,
      otherPlan: otherPlanOf(i, member.stripeSubscriptionId ?? null),
      pdf: i.invoice_pdf ?? null,
      hosted: i.hosted_invoice_url ?? null,
    }));
  // A Club plan Coworks still runs is Coworks' to collect: its invoices get no "Pay now" here.
  const coworks = Boolean(sub && (await isCoworksClubSubscription(sub)));
  // The Club's own unpaid invoice — never a Coworks one on the same customer (it'd get "Pay now").
  const openInv = list.data.find(
    (i) => i.status === "open" && i.amount_due > 0 && !otherPlanOf(i, member.stripeSubscriptionId ?? null) && !(coworks && invoiceSubscriptionId(i) === sub!.id),
  );

  const state: BillingView["state"] = !sub
    ? "none"
    : sub.status === "canceled"
      ? "canceled"
      : // Stripe's status, not "an invoice is open": a renewal sits open for up to
        // an hour before it's charged, and that isn't the member being late.
        sub.status === "past_due" || sub.status === "unpaid"
        ? "past_due"
        : sub.cancel_at_period_end
          ? "canceling"
          : "active";

  const end = item?.current_period_end;

  let upcoming: BillingView["upcoming"] = null;
  if (coming && sub) {
    const resumes = sub.pause_collection?.resumes_at;
    if (sub.pause_collection) {
      if (resumes && unit !== null) upcoming = { kind: "resumes", date: iso(resumes), amount: money(unit, currency), periodStart: iso(resumes), periodEnd: null };
    } else if (preview) {
      // A renewal is charged when its period starts — the line's start, which
      // is also the trial's end for billing that staff started "on a date".
      const line = preview.lines?.data[0];
      const start = line?.period?.start ?? end ?? preview.created;
      upcoming = { kind: "renewal", date: iso(start), amount: money(preview.amount_due, preview.currency), periodStart: iso(start), periodEnd: line?.period?.end ? iso(line.period.end) : null };
    } else if (end && unit !== null) {
      // The preview failed: the next charge is the period's end, at the plan's price.
      upcoming = { kind: "renewal", date: iso(end), amount: money(unit, currency), periodStart: iso(end), periodEnd: null };
    }
  }

  return {
    state,
    price: unit === null ? "" : `${money(unit, currency)}/${interval}`,
    amount: unit === null ? "" : money(unit, currency),
    periodEnd: end ? new Date(end * 1000).toISOString() : null,
    card,
    invoices,
    olderInvoices: list.has_more,
    open: openInv ? { id: openInv.id ?? "", amount: money(openInv.amount_due, openInv.currency) } : null,
    upcoming,
    viewOnly: stripeViewOnly(),
    coworks,
    canUndo: Boolean(sub?.cancel_at_period_end && (!coworks || isCanceledHere(sub))),
  };
}
