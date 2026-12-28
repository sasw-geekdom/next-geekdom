"use server";

import { revalidatePath, updateTag } from "next/cache";
import { LAUNCH_TAG } from "@/lib/admin/launch-tasks";
import { randomUUID } from "node:crypto";
import type Stripe from "stripe";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { EXIT_NOTE_MAX, EXIT_REASON_IDS, exitReasonLabel, type Cancellation, type ExitReason } from "@/lib/membership-exit";
import { adminAllowed, requireAdmin } from "@/lib/auth/session";
import { MANAGEMENT_ONLY_MESSAGE } from "@/lib/auth/roles";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS, type MemberDoc } from "@/lib/firebase/collections";
import { logActivity } from "@/lib/admin/activity";
import { getStripe, periodEnd, stripeViewOnly, toMemberStatus, VIEW_ONLY_MESSAGE } from "@/lib/stripe/server";
import { cardOf, getBilling, type BillingView } from "@/lib/stripe/billing";
import { CANCELED_HERE, clubItemOf, findBestCustomer, isSiteSubscription, KEPT_HERE, linkMember, summarize } from "@/lib/stripe/link";
import { compActive } from "@/lib/perks";
import { env } from "@/lib/env";
import { planOf } from "@/lib/membership";
import * as z from "zod";
import { addMailbox, createOneOffInvoice, invoicePayer, mailboxPlan, removeMailbox, setEnterpriseBilling } from "@/lib/stripe/extras";
import { sendSafely } from "@/lib/email/resend";
import { getTeamRecord } from "@/lib/teams";
import { invoiceEmail, receiptEmail } from "@/lib/email/member-templates";
import { CLUB_MAILBOX_FROM, clubMailboxOpen } from "@/lib/transition";
import { idempotencyKey, liveSubscription, versionOf } from "@/lib/stripe/idempotency";
import { checkMove } from "@/lib/stripe/move-check";

/*
  STAFF'S STRIPE CONTROLS in a member's slide-out (ADMIN ONLY):

    · stripeSnapshot   what Stripe has for them — linked customer, card on
                       file, Club subscription, any other active plan
                       (Coworks' Community Membership) — read when the
                       slide-out opens
    · memberBilling    their BILLING HISTORY — the same Stripe read as the
                       member's own Manage billing (getBilling), so staff and
                       member see the same invoices: upcoming, paid, due,
                       void, with Stripe's PDF and receipt. READ ONLY, every
                       admin (staff see billing read-only); nothing here can
                       charge, refund or pay.
    · linkStripe       link by EMAIL or customer id (cus_…) — for members
                       whose Stripe email differs from their Club one
    · startClubBilling the Club subscription on the card already on file,
                       TODAY or ON A DATE (Stripe's trial_end — nothing is
                       charged before it). Staff handle the switch from
                       Coworks: pick the day their Coworks plan ends, then
                       end that plan in Coworks. A complimentary member's
                       billing can't start before their period ends.
    · cancelClubBilling CANCEL a Stripe-billed membership from here (it was
                       a trip to Stripe's dashboard): at the END OF THE PAID
                       PERIOD (they keep access until then; undo with
                       keepClubBilling) or TODAY (access ends now, no
                       refund). The webhook then sends the member the same
                       emails as their own cancel, and records the status.
                       The reason is the exit survey's list, from staff.

  Every write is logged. Members are never charged without a card they
  saved themselves (Checkout, the billing drawer, or Coworks before).
*/

export interface StripeSnapshot {
  configured: boolean;
  /** Billing is view-only on this copy (STRIPE_VIEW_ONLY) — the panel hides what would change it. */
  viewOnly: boolean;
  customerId: string | null;
  card: string | null;
  club: {
    status: string;
    price: string;
    next: string | null;
    canceling: boolean;
    /** Coworks set this Club plan up — "Move to Club billing" puts it on the site's own billing. */
    fromCoworks: boolean;
    /** Moved here from Coworks and not charged yet: the move can still be undone. ISO of the first charge. */
    undoMoveBy: string | null;
  } | null;
  other: string[];
  /** Each OTHER live plan they pay on Geekdom's account (Coworks' Community and the like): name, price, next charge. */
  otherPlans: { name: string; price: string; next: string | null; status: string; ending: boolean }[];
  /** Linked to a customer this copy's Stripe account doesn't have (live vs test keys). */
  elsewhere?: boolean;
}

async function member(id: string) {
  const ref = getAdminDb().collection(COLLECTIONS.members).doc(id);
  const m = (await ref.get()).data() as MemberDoc | undefined;
  if (!m) throw new Error("That member no longer exists.");
  return { ref, m };
}

export async function stripeSnapshot(memberId: string): Promise<StripeSnapshot> {
  await requireAdmin();
  const configured = Boolean(env(process.env.STRIPE_SECRET_KEY));
  const viewOnly = stripeViewOnly();
  const { m } = await member(memberId);
  if (!configured || !m.stripeCustomerId) return { configured, viewOnly, customerId: m.stripeCustomerId ?? null, card: null, club: null, other: [], otherPlans: [] };
  const stripe = getStripe();
  // A customer from the OTHER Stripe account (linked on the live one, read here with test keys) is "missing", not an error.
  const customer = await stripe.customers.retrieve(m.stripeCustomerId, { expand: ["invoice_settings.default_payment_method"] }).catch((e) => {
    if ((e as { code?: string }).code === "resource_missing") return null;
    throw e;
  });
  if (!customer || customer.deleted) return { configured, viewOnly, customerId: customer ? null : m.stripeCustomerId, card: null, club: null, other: [], otherPlans: [], ...(customer ? {} : { elsewhere: true }) };
  const s = await summarize(customer);
  let card = cardOf(customer.invoice_settings?.default_payment_method as never);
  if (!card) card = cardOf((await stripe.paymentMethods.list({ customer: customer.id, type: "card", limit: 1 })).data[0]);
  const item = s.club ? await clubItemOf(s.club) : undefined;
  // The plans that AREN'T the Club, priced — what a Coworks member actually pays, and when next.
  const subs = await stripe.subscriptions.list({ customer: customer.id, status: "all", limit: 20 });
  const names = new Map<string, string>();
  const otherPlans: StripeSnapshot["otherPlans"] = [];
  for (const sub of subs.data) {
    if (!["active", "trialing", "past_due"].includes(sub.status) || sub.id === s.club?.id) continue;
    let cents = 0;
    const parts: string[] = [];
    for (const i of sub.items.data) {
      const pid = typeof i.price.product === "string" ? i.price.product : i.price.product.id;
      if (!names.has(pid)) names.set(pid, (await stripe.products.retrieve(pid).catch(() => null))?.name ?? "A plan");
      parts.push(names.get(pid)!);
      cents += (i.price.unit_amount ?? 0) * (i.quantity ?? 1);
    }
    const interval = sub.items.data[0]?.price.recurring?.interval ?? "month";
    otherPlans.push({ name: parts.join(" + "), price: `${usd(cents)}/${interval === "year" ? "year" : interval === "week" ? "week" : "month"}`, next: periodEnd(sub)?.toISOString() ?? null, status: sub.status, ending: sub.cancel_at_period_end });
  }
  return {
    configured,
    viewOnly,
    customerId: customer.id,
    card: card ? `${card.brand} •••• ${card.last4} · expires ${card.exp}` : null,
    club: s.club
      ? {
          status: s.club.status,
          price: item?.price.unit_amount != null ? `${usd(item.price.unit_amount)}/${item.price.recurring?.interval ?? "month"}` : "",
          next: periodEnd(s.club)?.toISOString() ?? null,
          canceling: s.club.cancel_at_period_end,
          fromCoworks: !isSiteSubscription(s.club),
          undoMoveBy: m.movedFromCoworks && s.club.id === m.stripeSubscriptionId && s.club.status === "trialing" ? m.movedFromCoworks.startsOn : null,
        }
      : null,
    other: s.activeOther,
    otherPlans,
  };
}

export async function memberBilling(memberId: string): Promise<BillingView | null> {
  await requireAdmin();
  const { m } = await member(memberId);
  return getBilling(m);
}

export async function linkStripe(memberId: string, query: string): Promise<{ ok: boolean; message: string }> {
  const admin = await adminAllowed("members.money");
  if (!admin) return { ok: false, message: MANAGEMENT_ONLY_MESSAGE };
  if (!env(process.env.STRIPE_SECRET_KEY)) return { ok: false, message: "Stripe isn't connected on this copy of the site." };
  const q = String(query ?? "").trim();
  if (!q) return { ok: false, message: "Enter their Stripe email or customer id (cus_…)." };
  try {
    const { m } = await member(memberId);
    let found;
    if (q.startsWith("cus_")) {
      const c = await getStripe().customers.retrieve(q);
      if (c.deleted) return { ok: false, message: "That Stripe customer was deleted." };
      found = await summarize(c);
    } else {
      found = await findBestCustomer(q);
    }
    if (!found) return { ok: false, message: `No Stripe customer found for ${q}.` };
    // One customer, one member.
    const clash = await getAdminDb().collection(COLLECTIONS.members).where("stripeCustomerId", "==", found.id).limit(1).get();
    if (!clash.empty && clash.docs[0].id !== memberId) return { ok: false, message: `That customer is already linked to ${clash.docs[0].data().name}.` };
    await linkMember(memberId, found);
    await logActivity(admin, { area: "members", action: "linked Stripe billing for", label: m.name, href: "/portal/admin/members" });
    revalidatePath("/portal/admin/members");
    return { ok: true, message: found.club ? "Linked — they're on the Club plan." : "Linked to their Stripe customer." };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Couldn't link them." };
  }
}

/*
  A LIKELY MATCH IN STRIPE, for a member who isn't linked (Jesse, December
  2026: "why are they having to do this when we have access to all the
  stripe data"). The app looks for them itself — their email in any
  capitalization (Stripe's list filter is exact), then the first and last
  name Coworks saves on every customer — and offers ONE candidate for
  Management to confirm. Never links on its own: names collide. Nothing
  found isn't a task: the welcome flow has them add a card on first sign-in.
  Read only. Customers already linked to another member are skipped.
*/
export interface StripeSuggestion {
  customerId: string;
  /** "Community Membership · $100/month" — or what's left if nothing is active. */
  plan: string;
  card: string | null;
  how: "email" | "name";
}

export async function stripeSuggestion(memberId: string): Promise<StripeSuggestion | null> {
  await requireAdmin();
  if (!env(process.env.STRIPE_SECRET_KEY)) return null;
  const { m } = await member(memberId);
  if (m.stripeCustomerId) return null;
  const stripe = getStripe();
  const quote = (v: string) => v.replace(/["\\]/g, "");
  const found = new Map<string, { c: import("stripe").Stripe.Customer; how: StripeSuggestion["how"] }>();
  const add = (list: import("stripe").Stripe.Customer[], how: StripeSuggestion["how"]) => list.forEach((c) => !found.has(c.id) && found.set(c.id, { c, how }));
  // 1. Their email, any capitalization.
  add((await stripe.customers.search({ query: `email:"${quote(m.email)}"`, limit: 10 }).catch(() => ({ data: [] }))).data, "email");
  // 2. The name Coworks saved (metadata first_name / last_name), any capitalization.
  const parts = m.name.trim().split(/\s+/);
  const first = (parts[0] ?? "").toLowerCase();
  const last = parts.length > 1 ? parts[parts.length - 1] : "";
  if (last.length > 1 && first.length > 1) {
    for (const v of new Set([last, last.toLowerCase(), last.toUpperCase(), last[0].toUpperCase() + last.slice(1).toLowerCase()])) {
      const r = await stripe.customers.search({ query: `metadata["last_name"]:"${quote(v)}"`, limit: 20 }).catch(() => ({ data: [] }));
      add(r.data.filter((c) => (c.metadata?.first_name ?? "").toLowerCase().startsWith(first.slice(0, 3))), "name");
    }
  }
  if (!found.size) return null;
  // Already somebody else's? Not a suggestion.
  const linked = new Set(
    (await getAdminDb().collection(COLLECTIONS.members).where("stripeCustomerId", "in", [...found.keys()].slice(0, 30)).get()).docs.map((d) => d.data().stripeCustomerId as string),
  );
  const candidates = [...found.values()].filter(({ c }) => !linked.has(c.id) && !c.deleted);
  if (!candidates.length) return null;
  // Best first — the welcome flow's rule: a Club plan, then any active plan, then a valid card, then the newest.
  const scored = await Promise.all(candidates.map(async ({ c, how }) => ({ c, how, s: await summarize(c) })));
  const score = (x: (typeof scored)[number]) => (x.s.club ? 8 : 0) + (x.s.activeOther.length ? 4 : 0) + (x.s.validCard ? 2 : 0) + (x.how === "email" ? 1 : 0);
  const best = scored.sort((a, b) => score(b) - score(a) || b.c.created - a.c.created)[0];
  const item = best.s.club ? await clubItemOf(best.s.club) : undefined;
  const plan = best.s.club
    ? `Club Membership${item?.price.unit_amount != null ? ` · ${usd(item.price.unit_amount)}/${item.price.recurring?.interval ?? "month"}` : ""}`
    : best.s.activeOther.length
      ? best.s.activeOther.join(", ")
      : best.s.validCard
        ? "No active plan · card on file"
        : "No active plan";
  let card = cardOf(best.c.invoice_settings?.default_payment_method as never);
  if (!card) card = cardOf((await stripe.paymentMethods.list({ customer: best.c.id, type: "card", limit: 1 }).catch(() => ({ data: [] }))).data[0]);
  return { customerId: best.c.id, plan, card: card ? `${card.brand} •••• ${card.last4}` : null, how: best.how };
}

/** startOn: "now" or an ISO date (the day billing begins). */
export async function startClubBilling(memberId: string, startOn: string): Promise<{ ok: boolean; message: string }> {
  const admin = await adminAllowed("members.money");
  if (!admin) return { ok: false, message: MANAGEMENT_ONLY_MESSAGE };
  if (stripeViewOnly()) return { ok: false, message: VIEW_ONLY_MESSAGE };
  if (!env(process.env.STRIPE_SECRET_KEY)) return { ok: false, message: "Stripe isn't connected on this copy of the site." };
  try {
    const { ref, m } = await member(memberId);
    if (!m.stripeCustomerId) return { ok: false, message: "Link them to a Stripe customer first." };
    if (m.teamOwnerId) return { ok: false, message: "Teammates are billed through their team's owner." };
    const plan = planOf(m.plan);
    const price = plan.id === "team" ? env(process.env.STRIPE_PRICE_TEAM) : plan.id === "solo" ? env(process.env.STRIPE_PRICE_SOLO) ?? env(process.env.STRIPE_MEMBERSHIP_PRICE_ID) : undefined;
    if (!price) return { ok: false, message: plan.id === "enterprise" ? "Enterprise is billed by agreement, not here." : `There's no Stripe price for the ${plan.name} plan.` };

    const stripe = getStripe();
    const customer = await stripe.customers.retrieve(m.stripeCustomerId, { expand: ["invoice_settings.default_payment_method"] });
    if (customer.deleted) return { ok: false, message: "Their Stripe customer was deleted." };
    const s = await summarize(customer);
    if (s.club) return { ok: false, message: "They already have a Club subscription." };
    const pm =
      (customer.invoice_settings?.default_payment_method as { id?: string } | null)?.id ??
      (await stripe.paymentMethods.list({ customer: customer.id, type: "card", limit: 1 })).data[0]?.id;
    if (!pm) return { ok: false, message: "There's no card on file. Ask them to add one in the portal (Profile → Manage billing)." };

    // When billing starts: the chosen day — and never inside a complimentary period.
    let start = startOn === "now" ? null : new Date(startOn);
    if (start && Number.isNaN(start.getTime())) return { ok: false, message: "Pick a start date." };
    if (compActive(m.comp) && m.comp.until) {
      const compEnd = new Date(m.comp.until);
      if (!start || start < compEnd) start = compEnd;
    }
    if (start && start.getTime() < Date.now() + 3600_000) start = null; // "today" really means now

    const trialEnd = start ? Math.floor(start.getTime() / 1000) : null;
    // Two clicks, tabs or staff starting the same billing get ONE subscription.
    const sub = await liveSubscription(
      await stripe.subscriptions.create(
        {
          customer: customer.id,
          items: [{ price }],
          default_payment_method: pm,
          ...(trialEnd ? { trial_end: trialEnd } : {}),
          metadata: { plan: plan.id, name: m.name, memberId, startedBy: admin.email },
        },
        { idempotencyKey: idempotencyKey("start-club", [memberId, customer.id, price, pm, trialEnd, versionOf(m)]) },
      ),
    );
    const end = periodEnd(sub);
    await ref.set(
      {
        stripeSubscriptionId: sub.id,
        status: toMemberStatus(sub.status),
        currentPeriodEnd: end ? Timestamp.fromDate(end) : null,
        cancelAtPeriodEnd: false,
        updatedAt: Timestamp.now(),
      },
      { merge: true },
    );
    const when = start ? new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", month: "long", day: "numeric", year: "numeric" }).format(start) : "today";
    await logActivity(admin, { area: "members", action: `started Club billing (from ${when}) for`, label: m.name, href: "/portal/admin/members" });
    revalidatePath("/portal/admin/members");
    return {
      ok: true,
      message: start
        ? `Club billing starts ${when} on their card on file — nothing is charged before then.${s.activeOther.length ? " Now end their Coworks plan in Coworks for the same day." : ""}`
        : `Club billing started today — the first payment is on their card on file.${s.activeOther.length ? " Now end their Coworks plan in Coworks." : ""}`,
    };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Couldn't start billing." };
  }
}

/*
  MOVE TO CLUB BILLING (December 2026). 18 members pay "Club Membership"
  through a subscription COWORKS made in Geekdom's Stripe account. Ending
  Coworks cleanly means each moves onto the site's OWN Club billing:

    · a new subscription at the site's price for their plan, on the card the
      Coworks plan uses, starting the day the Coworks plan would RENEW
      (trial_end — nothing is charged before then);
    · the Coworks plan set to end at the close of what they've paid for, and
      MARKED (`geekdom_moved_to`) so the webhook ignores its winding down —
      otherwise it would email "your membership is set to end" and, on the
      day, "has ended" and cut their access;
    · their record points at the new subscription.

  One click, no double charge, nothing to do in Coworks. Anything else on
  the Coworks plan (a $20 mailbox, parking) ends with it — the review says
  so. A REVIEW first (read only, shown on a view-only copy too); Management
  only; logged. If marking the Coworks plan fails, the new subscription is
  canceled, so a member is never left with two.
*/

export interface MovePlan {
  ok: true;
  name: string;
  plan: string;
  /** What the site will bill, from the start date. */
  newPrice: string;
  /** Their real bill, before and after — discounts included, mailbox and all. */
  paysNow: string;
  paysAfter: string;
  /** The Coworks plan as it stands: its items and total. */
  coworks: { items: string[]; total: string; collection: "automatic" | "invoice" };
  /** The first charge on the site's billing — the day the Coworks plan would renew. */
  startsOn: string;
  card: string;
  /** Items on the Coworks plan that aren't the Club — they end too. */
  alsoEnding: string[];
  /** What moves across with the membership (a mailbox at the Club's own price). */
  carries: string[];
}

/** A Coworks-made Club plan for this customer: the one on the record if it's that, else the only one Stripe has. */
async function coworksClubPlanFor(m: MemberDoc): Promise<Stripe.Subscription> {
  const stripe = getStripe();
  const expand = ["items.data.price.product", "default_payment_method"];
  const isCoworksClub = (sub: Stripe.Subscription) =>
    !isSiteSubscription(sub) && !sub.metadata?.geekdom_moved_to && sub.items.data.some((i) => typeof i.price.product !== "string" && "name" in i.price.product && /club membership/i.test(i.price.product.name));
  if (m.stripeSubscriptionId) {
    const onRecord = await stripe.subscriptions.retrieve(m.stripeSubscriptionId, { expand }).catch(() => null);
    if (onRecord && isSiteSubscription(onRecord)) throw new Error("They're already on the site's Club billing.");
    if (onRecord?.metadata?.geekdom_moved_to) throw new Error("Already moved — their Coworks plan is ending.");
    if (onRecord && ["active", "trialing", "past_due"].includes(onRecord.status) && isCoworksClub(onRecord)) return onRecord;
  }
  // The record has none (imported before Coworks set their Club plan up) — find it.
  const found: Stripe.Subscription[] = [];
  for (const status of ["active", "trialing", "past_due"] as const) {
    const list = await stripe.subscriptions.list({ customer: m.stripeCustomerId!, status, limit: 20 });
    for (const sub of list.data) {
      const full = await stripe.subscriptions.retrieve(sub.id, { expand });
      if (isCoworksClub(full)) found.push(full);
    }
  }
  if (!found.length) throw new Error("They have no Club plan on Coworks to move.");
  if (found.length > 1) throw new Error("They have more than one Club plan on Coworks — open them in Stripe and check.");
  return found[0];
}

async function movePlanFor(memberId: string) {
  const { ref, m } = await member(memberId);
  if (m.teamOwnerId) throw new Error("Teammates are billed through their team's owner.");
  if (!m.stripeCustomerId) throw new Error("They aren't linked to Stripe yet.");
  const plan = planOf(m.plan);
  const price = plan.id === "team" ? env(process.env.STRIPE_PRICE_TEAM) : plan.id === "solo" ? env(process.env.STRIPE_PRICE_SOLO) : undefined;
  if (!price) throw new Error(plan.id === "enterprise" ? "Enterprise is billed by agreement — set it on their team." : `There's no Stripe price for the ${plan.name} plan.`);

  const stripe = getStripe();
  const sub = await coworksClubPlanFor(m);
  if (sub.cancel_at_period_end) throw new Error("Their Coworks plan is already set to end — use Start Club billing once it has.");
  if (sub.status === "past_due") throw new Error("Their Coworks plan is past due — sort that out before moving them.");

  const itemName = (i: (typeof sub.items.data)[number]) => (typeof i.price.product === "string" ? "A plan" : "name" in i.price.product ? i.price.product.name : "A plan");
  const cents = (i: (typeof sub.items.data)[number]) => (i.price.unit_amount ?? 0) * (i.quantity ?? 1);
  const items = sub.items.data.map((i) => `${itemName(i)} · ${usd(cents(i))}`);
  const total = usd(sub.items.data.reduce((sum, i) => sum + cents(i), 0));
  const extras = sub.items.data.filter((i) => !/club membership/i.test(itemName(i)));

  // Starts when the Coworks plan would renew: its trial's end, else the end of the paid period.
  const renewsAt = sub.status === "trialing" && sub.trial_end ? new Date(sub.trial_end * 1000) : periodEnd(sub);
  if (!renewsAt) throw new Error("Couldn't tell when their Coworks plan renews.");

  // A MAILBOX on the Coworks plan moves too — as a Club mailbox — when it's the
  // only extra, costs what the Club's does, and renews once Club mailboxes
  // start. Otherwise it ends with the Coworks plan, and the review says so.
  const mailboxPrice = env(process.env.STRIPE_PRICE_MAILBOX);
  const clubMailboxCents = mailboxPrice ? ((await stripe.prices.retrieve(mailboxPrice).catch(() => null))?.unit_amount ?? null) : null;
  const carryMailbox =
    extras.length === 1 &&
    /mailbox/i.test(itemName(extras[0])) &&
    clubMailboxCents != null &&
    cents(extras[0]) === clubMailboxCents &&
    renewsAt.getTime() >= Date.parse(`${CLUB_MAILBOX_FROM}T06:00:00Z`);
  const alsoEnding = carryMailbox ? [] : extras.map((i) => `${itemName(i)} (${usd(cents(i))}/month)`);

  // The card: the Coworks plan's own, else the customer's default, else any card on file.
  const customer = await stripe.customers.retrieve(m.stripeCustomerId, { expand: ["invoice_settings.default_payment_method"] });
  if (customer.deleted) throw new Error("Their Stripe customer was deleted.");
  const subPm = sub.default_payment_method && typeof sub.default_payment_method !== "string" ? sub.default_payment_method : null;
  const defPm = customer.invoice_settings?.default_payment_method && typeof customer.invoice_settings.default_payment_method !== "string" ? customer.invoice_settings.default_payment_method : null;
  const anyPm = (await stripe.paymentMethods.list({ customer: customer.id, type: "card", limit: 1 })).data[0] ?? null;
  const pm = (subPm?.type === "card" ? subPm : null) ?? (defPm?.type === "card" ? defPm : null) ?? anyPm;
  if (!pm?.card) throw new Error("There's no card on file. Ask them to add one in the portal (Profile → Manage billing), then move them.");

  const renews = renewsAt;

  const priceObj = await stripe.prices.retrieve(price);
  // Never move someone into paying more, or charge them on the spot (lib/stripe/move-check.ts).
  const check = await checkMove({
    sub,
    customer,
    isClub: (i) => /club membership/i.test(itemName(i)),
    clubCents: priceObj.unit_amount ?? 0,
    mailboxCents: carryMailbox ? clubMailboxCents! : 0,
    renewsAt,
    comp: m.comp,
  });
  if (check.why) throw new Error(`${check.why}.`);
  const view: MovePlan = {
    ok: true,
    name: m.name,
    plan: plan.name,
    newPrice: `${usd(priceObj.unit_amount ?? 0)}/month`,
    paysNow: `${usd(check.nowCents)}/month`,
    paysAfter: `${usd(check.afterCents)}/month`,
    coworks: { items, total: `${total}/month`, collection: sub.collection_method === "send_invoice" ? "invoice" : "automatic" },
    startsOn: renews.toISOString(),
    card: `${pm.card.brand.charAt(0).toUpperCase()}${pm.card.brand.slice(1)} •••• ${pm.card.last4}`,
    alsoEnding,
    carries: carryMailbox ? [`Mailbox · ${usd(clubMailboxCents!)}/month`] : [],
  };
  return { ref, m, plan, price, sub, pm: pm.id, renews, view, mailbox: carryMailbox ? mailboxPrice! : null };
}

/** The review: what the move will do. Read only — shown on a view-only copy too. */
export async function previewMoveToClub(memberId: string): Promise<MovePlan | { ok: false; message: string }> {
  const admin = await adminAllowed("members.money");
  if (!admin) return { ok: false, message: MANAGEMENT_ONLY_MESSAGE };
  if (!env(process.env.STRIPE_SECRET_KEY)) return { ok: false, message: "Stripe isn't connected on this copy of the site." };
  try {
    return (await movePlanFor(memberId)).view;
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Couldn't read their billing." };
  }
}

export async function moveToClubBilling(memberId: string): Promise<{ ok: boolean; message: string }> {
  const admin = await adminAllowed("members.money");
  if (!admin) return { ok: false, message: MANAGEMENT_ONLY_MESSAGE };
  if (stripeViewOnly()) return { ok: false, message: VIEW_ONLY_MESSAGE };
  if (!env(process.env.STRIPE_SECRET_KEY)) return { ok: false, message: "Stripe isn't connected on this copy of the site." };
  let created: string | null = null;
  try {
    const { ref, m, plan, price, sub, pm, renews, view, mailbox } = await movePlanFor(memberId);
    const stripe = getStripe();
    // Billing starts when the Coworks plan would renew — nothing charged before
    // then. Always: a plan renewing within the hour is refused (checkMove),
    // because that would charge at once and couldn't be undone.
    const mailboxMeta = { app: "next-geekdom", kind: "mailbox", memberId, name: m.name, addedBy: admin.email };
    const trialEnd = Math.floor(renews.getTime() / 1000);
    // Two clicks, tabs or staff moving the same member get ONE new subscription
    // (and "Move all" beside a single Move can't make a second).
    const next = await liveSubscription(
      await stripe.subscriptions.create(
        {
          customer: typeof sub.customer === "string" ? sub.customer : sub.customer.id,
          items: [{ price }, ...(mailbox ? [{ price: mailbox, metadata: mailboxMeta }] : [])],
          default_payment_method: pm,
          trial_end: trialEnd,
          metadata: { plan: plan.id, name: m.name, memberId, startedBy: admin.email, movedFrom: sub.id },
        },
        { idempotencyKey: idempotencyKey("move-club", [memberId, sub.id, price, mailbox, pm, trialEnd, versionOf(m)]) },
      ),
    );
    created = next.id;
    // The Coworks plan: ends at the close of what they've paid for, marked so the webhook leaves it alone.
    await stripe.subscriptions.update(sub.id, { cancel_at_period_end: true, metadata: { geekdom_moved_to: next.id, geekdom_moved_by: admin.email } });
    created = null; // both done — nothing to undo
    const end = periodEnd(next) ?? renews;
    await ref.set(
      {
        stripeSubscriptionId: next.id,
        status: toMemberStatus(next.status),
        currentPeriodEnd: Timestamp.fromDate(end),
        cancelAtPeriodEnd: false,
        movedFromCoworks: { subscriptionId: sub.id, at: Timestamp.now(), by: admin.email, startsOn: renews.toISOString() },
        ...(mailbox
          ? { mailbox: { since: Timestamp.fromDate(renews), by: admin.email, subscriptionId: next.id, itemId: next.items.data.find((i) => i.price.id === mailbox)!.id, separate: false } }
          : {}),
        updatedAt: Timestamp.now(),
      },
      { merge: true },
    );
    const when = new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", month: "long", day: "numeric", year: "numeric" }).format(renews);
    await logActivity(admin, { area: "members", action: `moved to Club billing (from ${when}) —`, label: m.name, href: `/portal/admin/members?m=${memberId}` });
    updateTag(LAUNCH_TAG);
    revalidatePath("/portal/admin/members");
    revalidatePath("/portal/admin");
    return {
      ok: true,
      message: `Moved. Club billing starts ${when} on ${view.card}, and their Coworks plan stops renewing — no double charge.${view.carries.length ? " Their mailbox moves too." : ""}${view.alsoEnding.length ? ` ${view.alsoEnding.join(" and ")} ends with it.` : ""}`,
    };
  } catch (e) {
    // Never two subscriptions: if the Coworks plan couldn't be marked, take the new one back.
    if (created) {
      await getStripe().subscriptions.cancel(created).catch(() => {});
      // A new record version, so trying again makes a new subscription instead
      // of Stripe replaying the one just taken back.
      await getAdminDb().collection(COLLECTIONS.members).doc(memberId).set({ updatedAt: Timestamp.now() }, { merge: true }).catch(() => {});
    }
    return { ok: false, message: e instanceof Error ? e.message : "Couldn't move their billing." };
  }
}

/**
 * MOVE SEVERAL — "Move all ready" on Move from Coworks. One at a time, each
 * the same as moving one (its own checks, its own record, its own log
 * line); a failure on one never stops the rest. Management only.
 */
export async function moveManyToClub(memberIds: string[]): Promise<{ ok: boolean; message: string; results: { memberId: string; ok: boolean; message: string }[] }> {
  const admin = await adminAllowed("members.money");
  if (!admin) return { ok: false, message: MANAGEMENT_ONLY_MESSAGE, results: [] };
  if (!Array.isArray(memberIds) || memberIds.length > 100) return { ok: false, message: "Pick up to 100 members.", results: [] };
  const results: { memberId: string; ok: boolean; message: string }[] = [];
  for (const id of memberIds) {
    if (typeof id !== "string") continue;
    const r = await moveToClubBilling(id);
    results.push({ memberId: id, ...r });
  }
  const moved = results.filter((r) => r.ok).length;
  const failed = results.length - moved;
  revalidatePath("/portal/admin/coworks");
  return { ok: failed === 0, message: `Moved ${moved} of ${results.length}.${failed ? ` ${failed} didn't move — each says why.` : ""}`, results };
}

/**
 * UNDO A MOVE — until the first charge on the site's side (the new plan is
 * still in its trial). The Coworks plan renews again as before, the site's
 * plan is canceled, the record points back. Both plans are QUIET for a few
 * minutes (`stripeQuiet`) so the webhook doesn't read this as the member
 * leaving and coming back — no emails, no change of status. Management.
 */
export async function undoMoveToClub(memberId: string): Promise<{ ok: boolean; message: string }> {
  const admin = await adminAllowed("members.money");
  if (!admin) return { ok: false, message: MANAGEMENT_ONLY_MESSAGE };
  if (stripeViewOnly()) return { ok: false, message: VIEW_ONLY_MESSAGE };
  try {
    const { ref, m } = await member(memberId);
    const moved = m.movedFromCoworks;
    if (!moved || !m.stripeSubscriptionId) return { ok: false, message: "They haven't been moved." };
    const stripe = getStripe();
    const [next, old] = await Promise.all([stripe.subscriptions.retrieve(m.stripeSubscriptionId), stripe.subscriptions.retrieve(moved.subscriptionId)]);
    if (next.status !== "trialing") return { ok: false, message: "Their first Club charge has already happened, so the move can't be undone. Cancel their Club membership instead." };
    if (old.status === "canceled" || old.metadata?.geekdom_moved_to !== next.id) return { ok: false, message: "Their Coworks plan has already ended, so there's nothing to go back to." };

    const db = getAdminDb();
    const until = Timestamp.fromMillis(Date.now() + 15 * 60_000);
    await Promise.all([next.id, old.id].map((id) => db.collection(COLLECTIONS.stripeQuiet).doc(id).set({ until, by: admin.email, why: "undo Coworks move" })));

    // The Coworks plan renews again, unmarked.
    await stripe.subscriptions.update(old.id, { cancel_at_period_end: false, metadata: { geekdom_moved_to: "", geekdom_moved_by: "" } });
    try {
      await stripe.subscriptions.cancel(next.id);
    } catch (e) {
      // Never two live plans: put the Coworks plan back to "moved".
      await stripe.subscriptions.update(old.id, { cancel_at_period_end: true, metadata: { geekdom_moved_to: next.id, geekdom_moved_by: moved.by } }).catch(() => {});
      throw e;
    }
    const end = periodEnd(old);
    await ref.set(
      {
        stripeSubscriptionId: old.id,
        status: toMemberStatus(old.status),
        currentPeriodEnd: end ? Timestamp.fromDate(end) : null,
        cancelAtPeriodEnd: false,
        movedFromCoworks: FieldValue.delete(),
        // A mailbox that moved with them goes back to being Coworks' (it never stopped there).
        ...(m.mailbox?.subscriptionId === next.id ? { mailbox: FieldValue.delete() } : {}),
        updatedAt: Timestamp.now(),
      },
      { merge: true },
    );
    await logActivity(admin, { area: "members", action: "undid the move to Club billing —", label: m.name, href: `/portal/admin/members?m=${memberId}` });
    updateTag(LAUNCH_TAG);
    revalidatePath("/portal/admin/coworks");
    revalidatePath("/portal/admin/members");
    return { ok: true, message: `Undone. ${m.name.split(" ")[0]} stays on their Coworks plan, which renews as before.` };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Couldn't undo the move." };
  }
}

/** The member's Club subscription, for cancel/keep — refused for a teammate (the owner pays). */
async function clubOf(memberId: string) {
  const { ref, m } = await member(memberId);
  if (m.teamOwnerId) throw new Error("Teammates are on their team owner's billing — cancel the owner's, or remove them from the team.");
  if (!m.stripeSubscriptionId) throw new Error("They have no Club subscription. Set their status instead.");
  const sub = await getStripe().subscriptions.retrieve(m.stripeSubscriptionId);
  if (sub.status === "canceled" || sub.status === "incomplete_expired") throw new Error("Their subscription has already ended.");
  return { ref, m, sub };
}

const dateOf = (d: Date | null) =>
  d ? new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", month: "long", day: "numeric", year: "numeric" }).format(d) : "the end of this period";

export async function cancelClubBilling(
  memberId: string,
  when: "end_of_period" | "now",
  survey?: { reason?: string | null; note?: string },
): Promise<{ ok: boolean; message: string }> {
  const admin = await adminAllowed("members.money");
  if (!admin) return { ok: false, message: MANAGEMENT_ONLY_MESSAGE };
  if (stripeViewOnly()) return { ok: false, message: VIEW_ONLY_MESSAGE };
  if (!env(process.env.STRIPE_SECRET_KEY)) return { ok: false, message: "Stripe isn't connected on this copy of the site." };
  if (when !== "end_of_period" && when !== "now") return { ok: false, message: "Pick when it ends." };
  try {
    const { ref, m, sub } = await clubOf(memberId);
    const reason = EXIT_REASON_IDS.includes(survey?.reason as ExitReason) ? (survey!.reason as ExitReason) : null;
    const note = typeof survey?.note === "string" ? survey.note.trim().slice(0, EXIT_NOTE_MAX) : "";
    const cancellation: Cancellation = { by: admin.name || admin.email, how: when, reason, note, at: new Date().toISOString() };
    const stripe = getStripe();
    let message: string;
    if (when === "now") {
      // The webhook (customer.subscription.deleted) marks them canceled, ends the team, and sends "has ended".
      // Marked first: it's how the webhook knows this was decided here, on a plan Coworks runs (lib/stripe/link.ts).
      await stripe.subscriptions.update(sub.id, { metadata: { [CANCELED_HERE]: "now" } });
      try {
        await stripe.subscriptions.cancel(sub.id, { invoice_now: false, prorate: false });
      } catch (e) {
        // Not canceled after all: a leftover mark would misread a later lapse on Coworks' side.
        await stripe.subscriptions.update(sub.id, { metadata: { [CANCELED_HERE]: "" } }).catch(() => {});
        throw e;
      }
      await ref.set({ cancellation, status: "canceled", cancelAtPeriodEnd: false, updatedAt: Timestamp.now() }, { merge: true });
      message = `${m.name}'s membership has ended. We've emailed them.`;
    } else {
      const endsAt = Math.floor((periodEnd(sub)?.getTime() ?? Date.now()) / 1000);
      const updated = await stripe.subscriptions.update(sub.id, { cancel_at_period_end: true, metadata: { [CANCELED_HERE]: String(endsAt) } });
      await ref.set({ cancellation, cancelAtPeriodEnd: true, updatedAt: Timestamp.now() }, { merge: true });
      message = `${m.name}'s membership ends ${dateOf(periodEnd(updated))} — they keep access until then. We've emailed them.`;
    }
    await logActivity(admin, {
      area: "members",
      action: `cancelled the membership (${when === "now" ? "today" : "at period end"}${reason ? `, ${exitReasonLabel(reason)}` : ""}) of`,
      label: m.name,
      href: "/portal/admin/members",
    });
    revalidatePath("/portal/admin/members");
    return { ok: true, message };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Couldn't cancel the membership." };
  }
}

/** Undo a cancel at period end — they stay, and get the "continues" email. */
export async function keepClubBilling(memberId: string): Promise<{ ok: boolean; message: string }> {
  const admin = await adminAllowed("members.money");
  if (!admin) return { ok: false, message: MANAGEMENT_ONLY_MESSAGE };
  if (stripeViewOnly()) return { ok: false, message: VIEW_ONLY_MESSAGE };
  if (!env(process.env.STRIPE_SECRET_KEY)) return { ok: false, message: "Stripe isn't connected on this copy of the site." };
  try {
    const { ref, m, sub } = await clubOf(memberId);
    if (!sub.cancel_at_period_end) return { ok: false, message: "Their membership isn't set to end." };
    await getStripe().subscriptions.update(sub.id, { cancel_at_period_end: false, metadata: { [CANCELED_HERE]: "", [KEPT_HERE]: new Date().toISOString() } });
    await ref.set({ cancellation: FieldValue.delete(), cancelAtPeriodEnd: false, updatedAt: Timestamp.now() }, { merge: true });
    await logActivity(admin, { area: "members", action: "undid the cancellation of", label: m.name, href: "/portal/admin/members" });
    revalidatePath("/portal/admin/members");
    return { ok: true, message: `${m.name}'s membership continues. We've emailed them.` };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Couldn't keep the membership." };
  }
}

/*
  BEYOND THE PLAN PRICE (lib/stripe/extras.ts) — Management only, logged:
  the mailbox add-on, one-off invoices, and an Enterprise account's custom
  monthly amount.
*/
type Done = { ok: boolean; message: string };
const failed = (e: unknown, fallback: string): Done => ({ ok: false, message: e instanceof Error ? e.message : fallback });

export async function addMailboxAction(memberId: string): Promise<Done> {
  const admin = await adminAllowed("members.money");
  if (!admin) return { ok: false, message: MANAGEMENT_ONLY_MESSAGE };
  if (stripeViewOnly()) return { ok: false, message: VIEW_ONLY_MESSAGE };
  try {
    const message = await addMailbox(memberId, admin.name || admin.email);
    const { m } = await member(memberId);
    await logActivity(admin, { area: "members", action: "added a mailbox for", label: m.name, href: "/portal/admin/members" });
    revalidatePath("/portal/admin/members");
    return { ok: true, message };
  } catch (e) {
    return failed(e, "Couldn't add the mailbox.");
  }
}

export async function removeMailboxAction(memberId: string): Promise<Done> {
  const admin = await adminAllowed("members.money");
  if (!admin) return { ok: false, message: MANAGEMENT_ONLY_MESSAGE };
  if (stripeViewOnly()) return { ok: false, message: VIEW_ONLY_MESSAGE };
  try {
    const message = await removeMailbox(memberId);
    const { m } = await member(memberId);
    await logActivity(admin, { area: "members", action: "removed the mailbox of", label: m.name, href: "/portal/admin/members" });
    revalidatePath("/portal/admin/members");
    return { ok: true, message };
  } catch (e) {
    return failed(e, "Couldn't remove the mailbox.");
  }
}

const invoiceSchema = z.object({
  lines: z
    .array(
      z.object({
        description: z.string().trim().min(2, "Describe each line.").max(200),
        cents: z.number().int().min(50, "Each line is at least $0.50.").max(10_000_000),
      }),
    )
    .min(1, "Add at least one line.")
    .max(10),
  mode: z.enum(["charge", "send"]),
  dueDays: z.number().int().min(1).max(60).default(7),
  /** The review this invoice came from (InvoicePreview.attempt): one review, one invoice. */
  attempt: z.string().uuid().optional(),
});

/*
  THE REVIEW BEFORE AN INVOICE MOVES MONEY (Jesse, December 2026 — "are we
  able to preview this before we charge"). Read only: who pays (a teammate's
  goes to the owner), the card a charge would go to, the due date, the lines
  and total, and the email they'll get exactly as rendered — the receipt
  after a charge, the invoice email for "send". `ready` says whether this
  copy can complete it: not when billing is view-only, and not a charge
  with no card on file.
*/
export interface InvoicePreview {
  payer: string;
  email: string;
  teammateOf: string | null;
  card: string | null;
  due: string | null;
  lines: [string, string][];
  total: string;
  mail: { subject: string; html: string };
  ready: boolean;
  blocked: string | null;
  /**
   * This review's id. The final button sends it back and it becomes the
   * Stripe idempotency key, so a double click or a second tab on the SAME
   * review makes one invoice and one charge; a new review is a new invoice.
   */
  attempt: string;
}

export async function previewOneOffInvoice(memberId: string, input: z.input<typeof invoiceSchema>): Promise<{ ok: true; preview: InvoicePreview } | { ok: false; message: string }> {
  const admin = await adminAllowed("members.money");
  if (!admin) return { ok: false, message: MANAGEMENT_ONLY_MESSAGE };
  const parsed = invoiceSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the invoice and try again." };
  const { lines, mode, dueDays } = parsed.data;
  try {
    const who = await invoicePayer(memberId);
    const cents = lines.reduce((s, l) => s + l.cents, 0);
    const total = usd(cents);
    const fmtDay = (d: Date) => new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", month: "long", day: "numeric", year: "numeric" }).format(d);
    const due = mode === "send" ? new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", month: "long", day: "numeric" }).format(new Date(Date.now() + dueDays * 86_400_000)) : null;
    const rows: [string, string][] = lines.map((l) => [l.description, usd(l.cents)]);
    const mail =
      mode === "charge"
        ? receiptEmail({ name: who.name, amount: total, date: fmtDay(new Date()), card: who.card ?? "their card", invoiceNumber: "assigned when it's charged", item: lines.map((l) => l.description).join(" · ") })
        : invoiceEmail({ name: who.name, total, lines: rows, due: due ?? "", number: "assigned when it's sent" });
    const blocked = stripeViewOnly()
      ? "Charging and sending are available on the live site, once Club billing moves from Coworks. Everything above is exactly what would happen."
      : mode === "charge" && !who.card
        ? `There's no card on file for ${who.name}. Send it to pay in the portal instead, or ask them to add a card.`
        : null;
    return { ok: true, preview: { payer: who.name, email: who.email, teammateOf: who.teammateOf, card: who.card, due, lines: rows, total, mail: { subject: mail.subject, html: mail.html }, ready: !blocked, blocked, attempt: randomUUID() } };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Couldn't prepare the review." };
  }
}

/*
  THE REVIEW BEFORE A MAILBOX IS ADDED (December 2026 — the invoice's review,
  for the other control that charges a card at once). Read only: who it's
  for, who pays and on which card, what's charged TODAY (the rest of the
  month, pro rata, when it rides their Club bill — or $50 when it's billed
  on its own, and why), what their monthly bill becomes, and the receipt
  they'll get.
*/
export interface MailboxPreview {
  name: string;
  payer: string;
  teammateOf: string | null;
  card: string | null;
  today: string;
  periodLabel: string | null;
  separateWhy: string | null;
  then: string;
  mail: { subject: string; html: string };
  ready: boolean;
  blocked: string | null;
}

export async function previewMailbox(memberId: string): Promise<{ ok: true; preview: MailboxPreview } | { ok: false; message: string }> {
  const admin = await adminAllowed("members.money");
  if (!admin) return { ok: false, message: MANAGEMENT_ONLY_MESSAGE };
  try {
    const p = await mailboxPlan(memberId);
    const today = usd(p.todayCents);
    const day = (iso: string) => new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", month: "long", day: "numeric" }).format(new Date(iso));
    const then = p.onClub
      ? `Then ${usd(5000)} with each monthly bill — their bill becomes ${p.nextBill ? `${usd(p.nextBill.cents)}/month from ${day(p.nextBill.date)}` : `${usd(5000)} more a month`}.`
      : `Then ${usd(5000)} every month${p.nextBill ? `, next on ${day(p.nextBill.date)}` : ""}.`;
    const mail = receiptEmail({
      name: p.payer,
      amount: today,
      date: new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", month: "long", day: "numeric", year: "numeric" }).format(new Date()),
      card: p.card ?? "their card",
      invoiceNumber: "assigned when it's charged",
      item: p.onClub ? "Mailbox · the rest of this month" : "Mailbox",
    });
    const blocked = !clubMailboxOpen()
      ? "Club mailboxes start January 1 at $50/month. Until then, members' mailboxes stay on Coworks at $20 — add it here on or after January 1."
      : stripeViewOnly()
      ? "Adding a mailbox is available on the live site, once Club billing moves from Coworks. Everything above is exactly what would happen."
      : p.hasMailbox
        ? `${p.name} already has a mailbox.`
        : !p.card
          ? `There's no card on file for ${p.payer}. Ask them to add one in the portal (Profile → Billing).`
          : !p.priceSet
            ? "The mailbox price isn't set up on Stripe yet."
            : null;
    return { ok: true, preview: { name: p.name, payer: p.payer, teammateOf: p.teammateOf, card: p.card, today, periodLabel: p.periodLabel, separateWhy: p.separateWhy, then, mail: { subject: mail.subject, html: mail.html }, ready: !blocked, blocked } };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Couldn't prepare the review." };
  }
}

/** A one-off invoice, card only (lib/stripe/extras.ts). "send" emails them to pay it in the portal. */
export async function oneOffInvoiceAction(memberId: string, input: z.input<typeof invoiceSchema>): Promise<Done> {
  const admin = await adminAllowed("members.money");
  if (!admin) return { ok: false, message: MANAGEMENT_ONLY_MESSAGE };
  if (stripeViewOnly()) return { ok: false, message: VIEW_ONLY_MESSAGE };
  const parsed = invoiceSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the invoice and try again." };
  const { lines, mode, dueDays, attempt } = parsed.data;
  try {
    const { invoice, payer, paid } = await createOneOffInvoice(memberId, lines, mode, dueDays, admin.name || admin.email, attempt ?? randomUUID());
    const total = usd(invoice.amount_due || invoice.total);
    const { m } = await member(memberId);
    await logActivity(admin, { area: "members", action: `${mode === "charge" ? "charged" : "sent"} a ${total} invoice to`, label: m.name, href: "/portal/admin/members" });
    revalidatePath("/portal/admin/members");
    if (mode === "charge") {
      return paid
        ? { ok: true, message: `Charged ${total} to ${payer.name}'s card. They'll get a receipt.` }
        : { ok: false, message: `The card was declined. The ${total} invoice is open — ${payer.name} can pay it in the portal with another card.` };
    }
    const due = invoice.due_date ? new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", month: "long", day: "numeric" }).format(new Date(invoice.due_date * 1000)) : `in ${dueDays} days`;
    const mail = invoiceEmail({ name: payer.name, total, lines: lines.map((l) => [l.description, usd(l.cents)]), due, number: invoice.number ?? "" });
    const sent = await sendSafely({ to: payer.email, mail: mail });
    return { ok: true, message: `${total} invoice sent to ${payer.name}, due ${due}.${sent ? "" : " (The email didn't send — tell them it's in Profile → Billing.)"}` };
  } catch (e) {
    return failed(e, "Couldn't create the invoice.");
  }
}

/** An Enterprise account's monthly amount, on card autopay. `startOn`: "now" or an ISO date. */
export async function enterpriseBillingAction(teamId: string, cents: number, startOn: string): Promise<Done> {
  const admin = await adminAllowed("members.money");
  if (!admin) return { ok: false, message: MANAGEMENT_ONLY_MESSAGE };
  if (stripeViewOnly()) return { ok: false, message: VIEW_ONLY_MESSAGE };
  if (typeof teamId !== "string" || !teamId) return { ok: false, message: "Missing team." };
  try {
    const message = await setEnterpriseBilling(teamId, Math.round(Number(cents)), String(startOn), admin.name || admin.email);
    const team = await getTeamRecord(teamId);
    await logActivity(admin, { area: "members", action: `set Enterprise billing to ${usd(Math.round(Number(cents)))}/month for`, label: team?.name ?? "a team", href: "/portal/admin/members/teams" });
    revalidatePath("/portal/admin/members/teams");
    revalidatePath("/portal/admin/members");
    return { ok: true, message };
  } catch (e) {
    return failed(e, "Couldn't set up the billing.");
  }
}

const usd = (cents: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: cents % 100 ? 2 : 0 }).format(cents / 100);
