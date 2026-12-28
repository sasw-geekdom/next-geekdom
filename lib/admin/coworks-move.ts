import "server-only";

import { checkMove } from "@/lib/stripe/move-check";
import type Stripe from "stripe";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS, type MemberDoc } from "@/lib/firebase/collections";
import { getStripe, periodEnd } from "@/lib/stripe/server";
import { isMovedSubscription, isSiteSubscription } from "@/lib/stripe/link";
import { planOf } from "@/lib/membership";
import { env } from "@/lib/env";
import { CLUB_MAILBOX_FROM } from "@/lib/transition";

/*
  MOVE FROM COWORKS — TEMPORARY (December 2026). The admin's one page for
  the migration: everyone Geekdom's Stripe account still bills through a
  Coworks plan, sorted by what moving them takes. Delete this file, the
  page (app/portal/admin/coworks), its component and the sidebar link
  together once the "Ready" and "Needs a decision" lists are empty.

  ONE READ: every live subscription on the account (a few hundred), each
  product's name once, then the members. Read only — moving happens in
  stripe-actions.ts (`moveToClubBilling`, `undoMoveToClub`).

  The groups:
    ready         a Club plan Coworks set up, Club items only, autopay, a
                  card on file, the record pointing at it — one click
    conversation  a Club plan Coworks set up, but something to talk about
                  first (a mailbox or parking on it, paid by invoice, no
                  card, past due, already ending, or the record points
                  elsewhere) — each says why
    decision      a member paying OTHER Coworks plans (Community and the
                  like): moving them to the Club changes what they pay —
                  Geekdom's call
    moved         moved here; Club billing starts at their renewal, undo
                  available until that first charge
  …and a count of people paying Coworks who aren't in the Club.
*/

export interface CoworksPlan {
  name: string;
  monthlyCents: number;
  /** ISO — the next charge, or when it ends. */
  next: string | null;
  ending: boolean;
  status: string;
}

export interface CoworksRow {
  memberId: string;
  name: string;
  email: string;
  plans: CoworksPlan[];
  card: string | null;
  /** Why it can't be one click (conversation), or what's pending (decision). */
  why?: string;
  /** Moves across with the membership (a mailbox at the Club's price). */
  carries?: string;
  /** Ready ones: their real monthly bill now, and after the move. */
  nowCents?: number;
  afterCents?: number;
}

export interface MovedRow {
  memberId: string;
  name: string;
  /** ISO — when Club billing starts (the first charge on our side). */
  startsOn: string;
  /** True until that first charge: the move can be undone. */
  undoable: boolean;
}

export interface CoworksMove {
  ready: CoworksRow[];
  conversation: CoworksRow[];
  decision: CoworksRow[];
  moved: MovedRow[];
  /** People paying Coworks who aren't Club members — counted, not listed. */
  notInClub: { people: number; monthlyCents: number };
  sandbox: boolean;
}

const CURRENT = ["active", "trialing", "past_due"];

function monthly(item: Stripe.SubscriptionItem): number {
  const unit = (item.price.unit_amount ?? 0) * (item.quantity ?? 1);
  const r = item.price.recurring;
  if (!r) return 0;
  const per = r.interval_count || 1;
  if (r.interval === "year") return unit / (12 * per);
  if (r.interval === "week") return (unit * 52) / (12 * per);
  return unit / per;
}

const productId = (i: Stripe.SubscriptionItem) => (typeof i.price.product === "string" ? i.price.product : i.price.product.id);
const customerId = (s: Stripe.Subscription) => (typeof s.customer === "string" ? s.customer : s.customer.id);

/** Run `fn` over a list, a few at a time — quick, and well under Stripe's rate limit. */
async function each<T>(items: Iterable<T>, atOnce: number, fn: (item: T) => Promise<void>): Promise<void> {
  const queue = [...items];
  await Promise.all(
    Array.from({ length: Math.min(atOnce, queue.length) }, async () => {
      for (let x = queue.shift(); x !== undefined; x = queue.shift()) await fn(x);
    }),
  );
}

/**
 * READ LIVE, NEVER CACHED: this page decides what people are charged. It was
 * 75 requests mostly one after another (10 seconds, December 28); what
 * doesn't depend on something else now runs together.
 */
export async function coworksMove(): Promise<CoworksMove | null> {
  const key = env(process.env.STRIPE_SECRET_KEY);
  if (!key) return null;
  const stripe = getStripe();

  const names = new Map<string, string>();
  const priceCents = async (id: string | undefined) => (id ? ((await stripe.prices.retrieve(id).catch(() => null))?.unit_amount ?? null) : null);
  const subsOf = async (status: "active" | "past_due" | "trialing") => {
    const list: Stripe.Subscription[] = [];
    for await (const s of stripe.subscriptions.list({ status, limit: 100 })) list.push(s);
    return list;
  };
  const [active, pastDue, trialing, snap, clubMailboxCents, soloCents, teamCents] = await Promise.all([
    subsOf("active"),
    subsOf("past_due"),
    subsOf("trialing"),
    getAdminDb().collection(COLLECTIONS.members).get(),
    // The Club's own mailbox price — a Coworks mailbox at the same price moves with the membership (stripe-actions.ts).
    priceCents(env(process.env.STRIPE_PRICE_MAILBOX)),
    priceCents(env(process.env.STRIPE_PRICE_SOLO)),
    priceCents(env(process.env.STRIPE_PRICE_TEAM)),
    (async () => {
      for await (const p of stripe.products.list({ limit: 100 })) names.set(p.id, p.name ?? "");
    })(),
  ]);
  const live = [...active, ...pastDue, ...trialing];
  for (const s of live) for (const i of s.items.data) if (!names.has(productId(i))) names.set(productId(i), (await stripe.products.retrieve(productId(i)).catch(() => null))?.name ?? "");

  const isClubItem = (i: Stripe.SubscriptionItem) => /club membership/i.test(names.get(productId(i)) ?? "");
  const isMailboxItem = (i: Stripe.SubscriptionItem) => /mailbox/i.test(names.get(productId(i)) ?? "");
  const mailboxFrom = Date.parse(`${CLUB_MAILBOX_FROM}T06:00:00Z`);
  // Coworks' billing: anything live that this site didn't make, isn't a mailbox of ours, and hasn't been moved.
  const coworks = live.filter((s) => !isSiteSubscription(s) && s.metadata?.kind !== "mailbox" && !isMovedSubscription(s));
  const byCustomer = new Map<string, Stripe.Subscription[]>();
  for (const s of coworks) byCustomer.set(customerId(s), [...(byCustomer.get(customerId(s)) ?? []), s]);
  const liveById = new Map(live.map((s) => [s.id, s]));

  const members = snap.docs.map((d) => ({ id: d.id, m: d.data() as MemberDoc })).filter(({ m }) => CURRENT.includes(m.status));
  const linked = new Set(members.map(({ m }) => m.stripeCustomerId).filter(Boolean) as string[]);

  const plansOf = (subs: Stripe.Subscription[]): CoworksPlan[] =>
    subs.map((s) => ({
      name: [...new Set(s.items.data.map((i) => names.get(productId(i)) || "A plan"))].join(" + "),
      monthlyCents: Math.round(s.items.data.reduce((sum, i) => sum + monthly(i), 0)),
      next: (s.status === "trialing" && s.trial_end ? new Date(s.trial_end * 1000) : periodEnd(s))?.toISOString() ?? null,
      ending: s.cancel_at_period_end,
      status: s.status,
    }));

  // Club members' Stripe customers, read together: their default card, and any discount (lib/stripe/move-check.ts).
  const customers = new Map<string, Stripe.Customer | null>();
  const wanted = new Set(members.map(({ m }) => m.stripeCustomerId).filter((c): c is string => Boolean(c && byCustomer.has(c))));
  await each(wanted, 12, async (c) => {
    const got = await stripe.customers.retrieve(c, { expand: ["invoice_settings.default_payment_method"] }).catch(() => null);
    customers.set(c, got && !got.deleted ? got : null);
  });

  // A card the move could use: the plan's own, else the customer's default, else any card.
  const cardCache = new Map<string, string | null>();
  async function cardFor(cus: string, sub: Stripe.Subscription): Promise<string | null> {
    if (cardCache.has(cus)) return cardCache.get(cus)!;
    const pmId = typeof sub.default_payment_method === "string" ? sub.default_payment_method : sub.default_payment_method?.id;
    let pm: Stripe.PaymentMethod | null = pmId ? await stripe.paymentMethods.retrieve(pmId).catch(() => null) : null;
    if (!pm) {
      const def = customers.get(cus)?.invoice_settings?.default_payment_method ?? null;
      pm = def && typeof def !== "string" ? def : null;
    }
    if (!pm?.card) pm = (await stripe.paymentMethods.list({ customer: cus, type: "card", limit: 1 }).catch(() => ({ data: [] }))).data[0] ?? null;
    const label = pm?.card ? `${pm.card.brand.charAt(0).toUpperCase()}${pm.card.brand.slice(1)} •••• ${pm.card.last4}` : null;
    cardCache.set(cus, label);
    return label;
  }

  const out: CoworksMove = { ready: [], conversation: [], decision: [], moved: [], notInClub: { people: 0, monthlyCents: 0 }, sandbox: key.startsWith("sk_test_") };

  await each(members, 12, async ({ id, m }) => {
    // Moved here already.
    if (m.movedFromCoworks) {
      const next = m.stripeSubscriptionId ? liveById.get(m.stripeSubscriptionId) : undefined;
      out.moved.push({ memberId: id, name: m.name, startsOn: m.movedFromCoworks.startsOn, undoable: next?.status === "trialing" });
    }
    if (!m.stripeCustomerId || m.teamOwnerId) return;
    const subs = byCustomer.get(m.stripeCustomerId) ?? [];
    if (!subs.length) return;
    const club = subs.filter((s) => s.items.data.some(isClubItem));
    const other = subs.filter((s) => !s.items.data.some(isClubItem));
    const row = { memberId: id, name: m.name, email: m.email };

    if (club.length) {
      const sub = club[0];
      const extraItems = sub.items.data.filter((i) => !isClubItem(i));
      const renews = (sub.status === "trialing" && sub.trial_end ? sub.trial_end * 1000 : periodEnd(sub)?.getTime()) ?? 0;
      const mailboxMoves =
        extraItems.length === 1 &&
        isMailboxItem(extraItems[0]) &&
        clubMailboxCents != null &&
        (extraItems[0].price.unit_amount ?? 0) * (extraItems[0].quantity ?? 1) === clubMailboxCents &&
        renews >= mailboxFrom;
      const extras = mailboxMoves ? [] : extraItems.map((i) => names.get(productId(i)) || "another plan");
      const onRecord = m.stripeSubscriptionId ? liveById.get(m.stripeSubscriptionId) : undefined;
      const card = await cardFor(m.stripeCustomerId, sub);
      // Would they pay more, or be charged on the spot? The same check the move itself makes.
      const clubCents = planOf(m.plan).id === "team" ? teamCents : planOf(m.plan).id === "solo" ? soloCents : null;
      const check =
        clubCents === null
          ? null
          : await checkMove({ sub, customer: customers.get(m.stripeCustomerId) ?? null, isClub: isClubItem, clubCents, mailboxCents: mailboxMoves ? clubMailboxCents! : 0, renewsAt: new Date(renews), comp: m.comp }).catch(() => ({ nowCents: 0, afterCents: 0, why: "Couldn't read what they pay now — open them in Stripe and check" }));
      const why =
        club.length > 1
          ? "More than one Club plan on Coworks — open them and check"
          : sub.cancel_at_period_end
            ? "Their Coworks plan is already set to end"
            : sub.status === "past_due"
              ? "Their Coworks plan is past due"
              : check?.why
                ? check.why
              : onRecord && onRecord.id !== sub.id && !isMovedSubscription(onRecord)
                ? "Their record points at a different live plan — open them and check"
                : sub.collection_method === "send_invoice"
                  ? "Pays by emailed invoice, not autopay — moving puts them on their card"
                  : !card
                    ? "No card on file — they add one in the portal first"
                    : extras.length
                      ? isMailboxItem(extraItems[0]) && extraItems.length === 1
                        ? renews < mailboxFrom
                          ? "Their mailbox renews before Club mailboxes start (January 1) — move them after that date"
                          : "Their Coworks mailbox price differs from the Club's — talk to them first"
                        : `${extras.join(" and ")} is on the same Coworks plan and would end with it`
                      : !["solo", "team"].includes(planOf(m.plan).id)
                        ? "Enterprise — billed by agreement, not here"
                        : null;
      const target = why ? out.conversation : out.ready;
      target.push({ ...row, plans: plansOf([sub, ...other]), card, ...(why ? { why } : {}), ...(mailboxMoves ? { carries: "Mailbox moves too" } : {}), ...(check && !why ? { nowCents: check.nowCents, afterCents: check.afterCents } : {}) });
      return;
    }
    // Only other Coworks plans: what they move to is Geekdom's call.
    out.decision.push({ ...row, plans: plansOf(other), card: null, why: "Pays a different Coworks plan — moving to the Club changes what they pay" });
  });

  for (const [cus, subs] of byCustomer) {
    if (linked.has(cus)) continue;
    out.notInClub.people++;
    out.notInClub.monthlyCents += Math.round(subs.reduce((sum, s) => (s.status === "trialing" ? sum : sum + s.items.data.reduce((t, i) => t + monthly(i), 0)), 0));
  }
  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);
  out.ready.sort(byName);
  out.conversation.sort(byName);
  out.decision.sort(byName);
  out.moved.sort((a, b) => a.startsOn.localeCompare(b.startsOn) || a.name.localeCompare(b.name));
  return out;
}
