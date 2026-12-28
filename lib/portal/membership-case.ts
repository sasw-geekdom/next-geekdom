import "server-only";

import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS, type MemberDoc } from "@/lib/firebase/collections";
import { getBilling, stripeConfigured } from "@/lib/stripe/billing";
import { summarize } from "@/lib/stripe/link";
import { getStripe, stripeViewOnly } from "@/lib/stripe/server";
import { compDate, compRunning, type CompPeriod } from "@/lib/perks";
import { cardExpired, type CardOnFile, type MembershipCase } from "@/lib/portal/card-rule";

type Member = Pick<MemberDoc, "stripeCustomerId" | "stripeSubscriptionId"> & { teamOwnerId?: string | null; comp?: CompPeriod | null };

/** What applies to this member, and the card on file — read from Stripe. The rule is lib/portal/card-rule.ts. */
export async function membershipCase(member: Member): Promise<MembershipCase> {
  if (member.teamOwnerId) {
    const owner = (await getAdminDb().collection(COLLECTIONS.members).doc(member.teamOwnerId).get()).data() as MemberDoc | undefined;
    return { kind: "team", owner: owner?.name ?? "your team's owner", company: owner?.company ?? "" };
  }
  const canAdd = stripeConfigured() && !stripeViewOnly();
  const comp = member.comp && compRunning(member.comp, Date.now()) ? member.comp : null;
  const complimentary = (card: CardOnFile | null): MembershipCase => ({ kind: "complimentary", label: comp!.label, until: comp!.until ? compDate(comp!.until) : null, card, canAdd });
  if (!member.stripeCustomerId || !stripeConfigured()) return comp ? complimentary(null) : { kind: "unbilled", other: [], card: null, canAdd };

  try {
    const billing = await getBilling(member);
    // A customer or subscription on their record that Stripe didn't give us: unread, not absent.
    if (!billing || (billing.state === "none" && member.stripeSubscriptionId)) return { kind: "unknown" };
    const c = billing.card;
    const card = c ? { label: `${c.brand} •••• ${c.last4}`, exp: c.exp, expired: cardExpired(c.exp, new Date()) } : null;
    if (comp) return complimentary(card);
    if (billing.state === "active" || billing.state === "past_due" || billing.state === "canceling") return { kind: "paying", coworks: billing.coworks, card, canAdd };
    const customer = await getStripe().customers.retrieve(member.stripeCustomerId);
    return { kind: "unbilled", other: customer.deleted ? [] : (await summarize(customer)).activeOther, card, canAdd };
  } catch (e) {
    console.error("[membership] couldn't read billing", e instanceof Error ? e.message : e);
    return { kind: "unknown" };
  }
}
