import "server-only";

import type Stripe from "stripe";
import { getStripe } from "@/lib/stripe/server";
import { compActive, compDate, type CompPeriod } from "@/lib/perks";

/*
  CAN THIS MEMBER BE MOVED WITHOUT PAYING MORE? (December 2026.) A move puts
  them on the Club's list price, and it used to look only at the Coworks
  plan's list price: nine members have a Coworks discount that makes the
  Club FREE, and moving them would have started charging $100 a month.
  Nobody had been moved.

  One answer, used by both the Move from Coworks page (who's "Ready") and
  the move itself (lib/admin/stripe-actions.ts), so the button can never do
  what the list says it won't. A reason stops the move; staff sort it out.
*/

const usd = (cents: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: cents % 100 ? 2 : 0 }).format(cents / 100);
const HOUR = 3600_000;

export interface MoveCheck {
  /** What Coworks' next bill really is, discounts included — everything on the plan. */
  nowCents: number;
  /** What the site would bill each month after the move. */
  afterCents: number;
  /** Why not, in staff's words. Null when it's safe. */
  why: string | null;
}

/** Any discount on the plan, on one of its items, or on the customer. */
const discounted = (sub: Stripe.Subscription, customer: Stripe.Customer | null) =>
  sub.discounts.length > 0 || sub.items.data.some((i) => (i.discounts ?? []).length > 0) || Boolean(customer?.discount);

const cents = (i: Stripe.SubscriptionItem) => (i.price.unit_amount ?? 0) * (i.quantity ?? 1);

export async function checkMove(o: {
  sub: Stripe.Subscription;
  customer: Stripe.Customer | null;
  /** Is this item the Club membership (as opposed to a mailbox)? */
  isClub: (i: Stripe.SubscriptionItem) => boolean;
  /** The Club price they'd move to. */
  clubCents: number;
  /** The Club mailbox price, when their mailbox moves too; else 0. */
  mailboxCents: number;
  renewsAt: Date;
  comp: CompPeriod | null | undefined;
}): Promise<MoveCheck> {
  const list = o.sub.items.data.reduce((s, i) => s + cents(i), 0);
  const afterCents = o.clubCents + o.mailboxCents;
  const off = discounted(o.sub, o.customer);
  // Only a discount makes the real bill differ from the list price, so only then ask Stripe.
  const nowCents = off ? (await getStripe().invoices.createPreview({ customer: typeof o.sub.customer === "string" ? o.sub.customer : o.sub.customer.id, subscription: o.sub.id })).total : list;
  const why = (() => {
    if (compActive(o.comp ?? null)) return `Complimentary here${o.comp!.until ? ` until ${compDate(o.comp!.until)}` : ""} — moving would start billing them`;
    if (o.sub.items.data.some((i) => i.price.recurring?.interval !== "month" || (i.price.recurring.interval_count ?? 1) !== 1)) return "Not billed monthly on Coworks — agree their price first";
    if (off) return `Has a Coworks discount: pays ${usd(nowCents)} a month now, would pay ${usd(afterCents)} after moving`;
    const club = o.sub.items.data.filter(o.isClub).reduce((s, i) => s + cents(i), 0);
    if (o.clubCents > club) return `Pays ${usd(club)} a month for the Club now, would pay ${usd(o.clubCents)} after moving`;
    if (o.renewsAt.getTime() - Date.now() < HOUR) return "Their Coworks plan is renewing right now. Try again once it has";
    return null;
  })();
  return { nowCents, afterCents, why };
}
