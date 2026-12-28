import "server-only";

import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS, type MemberDoc } from "@/lib/firebase/collections";
import { getBilling, stripeConfigured, type BillingCard } from "@/lib/stripe/billing";
import { summarize } from "@/lib/stripe/link";
import { getStripe, stripeViewOnly } from "@/lib/stripe/server";
import { compDate, compRunning, type CompPeriod } from "@/lib/perks";

/*
  WHAT APPLIES TO THIS MEMBER — one answer for the welcome flow's Membership
  step and the dashboard's "add a card" line, so they can't disagree.

  NO PRICES (Jesse, December 28, 2026): members know what they pay before
  they're invited, and a figure here was wrong for 21 of 77 — it was the
  plan's list price, without a Coworks discount or a mailbox. Real amounts
  are on their invoices, in Manage billing.

  "unknown" IS NOT "none". When Stripe can't be read, say that: it used to
  fall through to "none", which asked paying members for a card.
*/
export type MembershipCase =
  | { kind: "team"; owner: string; company: string }
  | { kind: "complimentary"; label: string; until: string | null }
  /** A Club subscription. `coworks`: one Coworks still runs. */
  | { kind: "paying"; card: string | null; coworks?: boolean }
  /** No Club subscription yet, but a card on file, or another Coworks plan they pay. */
  | { kind: "card"; card: string | null; other: string[] }
  /** Nothing on file. They can add a card now or later; it never blocks them. */
  | { kind: "none"; canAdd: boolean }
  | { kind: "unknown" };

type Member = Pick<MemberDoc, "stripeCustomerId" | "stripeSubscriptionId"> & { teamOwnerId?: string | null; comp?: CompPeriod | null };

const cardLabel = (c: BillingCard | null) => (c ? `${c.brand} •••• ${c.last4}` : null);

export async function membershipCase(member: Member): Promise<MembershipCase> {
  if (member.teamOwnerId) {
    const owner = (await getAdminDb().collection(COLLECTIONS.members).doc(member.teamOwnerId).get()).data() as MemberDoc | undefined;
    return { kind: "team", owner: owner?.name ?? "your team's owner", company: owner?.company ?? "" };
  }
  if (member.comp && compRunning(member.comp, Date.now())) {
    return { kind: "complimentary", label: member.comp.label, until: member.comp.until ? compDate(member.comp.until) : null };
  }
  // View-only billing (lib/stripe/server.ts) can't save a card, so don't offer to.
  const none: MembershipCase = { kind: "none", canAdd: stripeConfigured() && !stripeViewOnly() };
  if (!member.stripeCustomerId || !stripeConfigured()) return none;

  try {
    const billing = await getBilling(member);
    // A customer or subscription on their record that Stripe didn't give us: unread, not absent.
    if (!billing || (billing.state === "none" && member.stripeSubscriptionId)) return { kind: "unknown" };
    const card = cardLabel(billing.card);
    if (billing.state === "active" || billing.state === "past_due" || billing.state === "canceling") return { kind: "paying", card, coworks: billing.coworks };
    const customer = await getStripe().customers.retrieve(member.stripeCustomerId);
    const other = customer.deleted ? [] : (await summarize(customer)).activeOther;
    return card || other.length ? { kind: "card", card, other } : none;
  } catch (e) {
    console.error("[membership] couldn't read billing", e instanceof Error ? e.message : e);
    return { kind: "unknown" };
  }
}
