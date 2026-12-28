"use server";

import { revalidatePath } from "next/cache";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { EXIT_NOTE_MAX, EXIT_REASON_IDS, exitReasonLabel, type Cancellation, type ExitReason } from "@/lib/membership-exit";
import { logActivity } from "@/lib/admin/activity";
import { requireMember } from "@/lib/auth/session";
import { getMemberByEmail } from "@/lib/admin/queries";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { CANCELED_HERE, customerForMember, isCanceledHere, isCoworksClubSubscription, isPayableHere, KEPT_HERE } from "@/lib/stripe/link";
import { getStripe, stripeViewOnly, VIEW_ONLY_MESSAGE } from "@/lib/stripe/server";
import { stripeConfigured } from "@/lib/stripe/billing";
import { tryScheduleAfterComp } from "@/lib/stripe/after-comp";

/*
  A MEMBER'S BILLING ACTIONS — the drawer's writes (Geekdom decided members
  manage all billing in the portal and never see Stripe's hosted pages).

  WHO: always the SESSION's member, looked up by their email — never an id
  from the browser — and only the one who PAYS: a teammate on someone else's
  Team membership has no billing (the owner holds it). Card numbers never
  reach these: the browser sends them straight to Stripe (a SetupIntent);
  this only ever sees the SetupIntent's id.

  Stripe stays the source of truth. Each action also writes what it changed
  onto the member's record at once (so the page reads right immediately);
  the webhook writes the same thing when Stripe's event arrives.
*/

export interface BillingResult {
  ok: boolean;
  message: string;
}

async function payer() {
  const user = await requireMember();
  if (!stripeConfigured()) throw new Error("Billing isn't connected yet.");
  if (stripeViewOnly()) throw new Error(VIEW_ONLY_MESSAGE);
  const member = await getMemberByEmail(user.email);
  if (!member?.stripeCustomerId) throw new Error("There's no billing on this account.");
  if (member.teamOwnerId) throw new Error("Your team's owner handles the billing.");
  return member;
}

/** Create the member's Stripe customer if they have none. */
async function ensureCustomer() {
  const user = await requireMember();
  if (!stripeConfigured()) throw new Error("Billing isn't connected yet.");
  if (stripeViewOnly()) throw new Error(VIEW_ONLY_MESSAGE);
  const member = await getMemberByEmail(user.email);
  if (!member || member.stripeCustomerId || member.teamOwnerId) return;
  // The customer Stripe already has for their email (Coworks' usually), else a new one.
  await customerForMember(member);
}

/** Said wherever a member reaches for a Club plan Coworks still runs. "Coworks" is staff's word — never a member's. */
const COWORKS_BILLING_MESSAGE = "To change or cancel your plan, email club@geekdom.com and the Club team will sort it out.";

/** Our own messages and a bank's decline are written for people; Stripe's other errors ("No such customer: cus_…") aren't. */
const fail = (e: unknown): BillingResult => {
  const type = (e as { type?: string })?.type;
  if (typeof type === "string" && type.startsWith("Stripe") && type !== "StripeCardError") {
    console.error("[billing] Stripe refused", type, (e as Error).message);
    return { ok: false, message: "We couldn't reach your billing just now. Try again in a moment, or email club@geekdom.com." };
  }
  return { ok: false, message: e instanceof Error ? e.message : "Something went wrong. Try again." };
};

function refresh() {
  revalidatePath("/portal/profile");
  revalidatePath("/portal");
}

/**
 * Step 1 of a new card: a SetupIntent the browser confirms with Stripe directly.
 * A member with no Stripe customer yet (the welcome flow's "Add a card") gets
 * one here — after the welcome page's auto-link found none for their email.
 */
export async function startCardUpdate(): Promise<BillingResult & { clientSecret?: string }> {
  try {
    await ensureCustomer();
    const m = await payer();
    const si = await getStripe().setupIntents.create({
      customer: m.stripeCustomerId!,
      payment_method_types: ["card"],
      usage: "off_session",
      metadata: { memberId: m.id, app: "next-geekdom" },
    });
    return { ok: true, message: "", clientSecret: si.client_secret ?? undefined };
  } catch (e) {
    return fail(e);
  }
}

/**
 * Step 2: the browser confirmed the card with Stripe. Make it the card every
 * payment uses — and if something's owed, pay it with the new card now.
 */
export async function finishCardUpdate(setupIntentId: string): Promise<BillingResult> {
  try {
    const m = await payer();
    if (typeof setupIntentId !== "string" || !setupIntentId.startsWith("seti_")) throw new Error("That didn't come through. Try again.");
    const stripe = getStripe();
    const si = await stripe.setupIntents.retrieve(setupIntentId);
    const customer = typeof si.customer === "string" ? si.customer : si.customer?.id;
    // The SetupIntent must be THIS member's, and done.
    if (customer !== m.stripeCustomerId || si.status !== "succeeded") throw new Error("That card couldn't be saved. Try again.");
    const pm = typeof si.payment_method === "string" ? si.payment_method : si.payment_method?.id;
    if (!pm) throw new Error("That card couldn't be saved. Try again.");

    const hadCard = Boolean((await stripe.customers.retrieve(m.stripeCustomerId!).then((c) => (c.deleted ? null : c.invoice_settings?.default_payment_method)).catch(() => null)));
    await stripe.customers.update(m.stripeCustomerId!, { invoice_settings: { default_payment_method: pm } });
    if (m.stripeSubscriptionId) {
      // A returning member's old subscription has ended, and Stripe refuses to change one.
      const sub = await stripe.subscriptions.retrieve(m.stripeSubscriptionId);
      if (sub.status !== "canceled" && sub.status !== "incomplete_expired") await stripe.subscriptions.update(sub.id, { default_payment_method: pm });
    }

    // Anything owed TO THE CLUB? Pay it with the new card straight away. Only
    // the Club's: the same customer may owe a Coworks invoice, and that's
    // Coworks' to collect — updating a card here never pays it.
    const open = await stripe.invoices.list({ customer: m.stripeCustomerId!, status: "open", limit: 10 });
    let paid = 0;
    for (const inv of open.data) {
      if (!inv.id || inv.amount_due <= 0 || !(await isPayableHere(inv, { stripeSubscriptionId: m.stripeSubscriptionId }))) continue;
      try {
        await stripe.invoices.pay(inv.id, { payment_method: pm });
        paid += inv.amount_due;
      } catch {
        refresh();
        return { ok: false, message: "Your new card is saved, but the payment didn't go through. Try another card, or contact your bank." };
      }
    }
    // Complimentary: their billing now starts by itself the day the free period ends.
    const starts = await tryScheduleAfterComp(m.id);
    refresh();
    return {
      ok: true,
      message: paid
        ? `Card updated, and your ${usd(paid)} payment went through — you're all set.`
        : starts
          ? `Card saved. Nothing is charged before ${starts}.`
          : hadCard
          ? "Card updated. Future payments use the new card."
          : "Card saved.",
    };
  } catch (e) {
    return fail(e);
  }
}

/** Past due: retry what's owed on the card on file. */
export async function payNow(): Promise<BillingResult> {
  try {
    const m = await payer();
    const stripe = getStripe();
    // The Club's invoices only — never a Coworks invoice on the same customer.
    const open = await stripe.invoices.list({ customer: m.stripeCustomerId!, status: "open", limit: 10 });
    const due: typeof open.data = [];
    for (const i of open.data) if (i.id && i.amount_due > 0 && (await isPayableHere(i, { stripeSubscriptionId: m.stripeSubscriptionId }))) due.push(i);
    if (!due.length) return { ok: true, message: "Nothing's owed — you're all set." };
    let paid = 0;
    for (const inv of due) {
      try {
        await stripe.invoices.pay(inv.id!);
        paid += inv.amount_due;
      } catch {
        refresh();
        return { ok: false, message: "That card was declined again. Use a different card." };
      }
    }
    refresh();
    return { ok: true, message: `Paid ${usd(paid)}. Thanks — you're all set.` };
  } catch (e) {
    return fail(e);
  }
}

/**
 * Cancel at the end of the paid period — or, with `cancel` false, keep the
 * membership after all. `survey` is the exit survey (lib/membership-exit.ts):
 * optional, both parts; stored on the member for staff, cleared on undo.
 */
export async function setCancelAtPeriodEnd(cancel: boolean, survey?: { reason?: string | null; note?: string }): Promise<BillingResult> {
  try {
    const m = await payer();
    if (!m.stripeSubscriptionId) throw new Error("There's no subscription on this account.");
    // A Club plan Coworks still runs is changed in Coworks, by the Club team — not from here.
    // The exception is undoing a cancellation Management made HERE: the email about it offers exactly that.
    const now = await getStripe().subscriptions.retrieve(m.stripeSubscriptionId);
    if ((await isCoworksClubSubscription(now)) && (cancel || !isCanceledHere(now))) throw new Error(COWORKS_BILLING_MESSAGE);
    const sub = await getStripe().subscriptions.update(m.stripeSubscriptionId, {
      cancel_at_period_end: Boolean(cancel),
      ...(cancel ? {} : { metadata: { [CANCELED_HERE]: "", [KEPT_HERE]: new Date().toISOString() } }),
    });
    const reason = EXIT_REASON_IDS.includes(survey?.reason as ExitReason) ? (survey!.reason as ExitReason) : null;
    const note = typeof survey?.note === "string" ? survey.note.trim().slice(0, EXIT_NOTE_MAX) : "";
    const cancellation: Cancellation = { by: "member", how: "end_of_period", reason, note, at: new Date().toISOString() };
    await getAdminDb()
      .collection(COLLECTIONS.members)
      .doc(m.id)
      .set(
        { cancelAtPeriodEnd: sub.cancel_at_period_end, cancellation: sub.cancel_at_period_end ? cancellation : FieldValue.delete(), updatedAt: Timestamp.now() },
        { merge: true },
      );
    // In the activity log so staff see it — the member is the actor.
    await logActivity(
      { email: m.email, name: m.name },
      {
        area: "members",
        // Reads "Dana Ruiz cancelled their membership — I'm moving away".
        action: sub.cancel_at_period_end ? "cancelled their membership —" : "undid their cancellation —",
        label: sub.cancel_at_period_end ? (exitReasonLabel(reason) ?? "no reason given") : "they're staying",
        href: "/portal/admin/members",
      },
    );
    refresh();
    const end = sub.items.data[0]?.current_period_end;
    const date = end
      ? new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", month: "long", day: "numeric", year: "numeric" }).format(new Date(end * 1000))
      : "the end of this period";
    return {
      ok: true,
      message: cancel ? `Your membership will end on ${date}. You keep full access until then.` : "Welcome back — your membership continues.",
    };
  } catch (e) {
    return fail(e);
  }
}

const usd = (cents: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: cents % 100 ? 2 : 0 }).format(cents / 100);
