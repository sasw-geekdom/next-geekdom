import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { notifyTeammates } from "@/lib/team-notify";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS, type MemberDoc } from "@/lib/firebase/collections";
import { getStripe, periodEnd, stripeViewOnly, toMemberStatus } from "@/lib/stripe/server";
import { sendSafely } from "@/lib/email/resend";
import {
  cancellationConfirmedEmail,
  memberWelcomeEmail,
  membershipEndedEmail,
  paymentFailedEmail,
  receiptEmail,
  welcomeBackEmail,
  type Email,
} from "@/lib/email/member-templates";
import { cardOf } from "@/lib/stripe/billing";
import { PLAN_IDS, type PlanId } from "@/lib/membership";
import { syncTeamStatus } from "@/lib/team";
import type { ApplicationDoc } from "@/lib/firebase/collections";
import { logActivity } from "@/lib/admin/activity";
import { ensureTeamFor } from "@/lib/teams";
import { env } from "@/lib/env";
import { isClubInvoice, isClubSubscriptionLive, isCanceledHere, isCoworksClubInvoice, isCoworksClubSubscription, isMovedSubscription, KEPT_HERE } from "@/lib/stripe/link";
import { claimEvent, markHandled, releaseEvent, type Claim } from "@/lib/stripe/webhook-claim";

/*
  ONLY THE CLUB'S BILLING. Geekdom's Stripe account also bills Coworks'
  plans (Community Membership, Hybrid passes, its $20 mailbox, parking…),
  and once a member is LINKED to their Stripe customer every one of those
  events would find them. Treated as the membership, a Coworks charge sent
  a "Club membership" receipt beside Coworks' own, and ending someone's
  Coworks plan during the move read as their membership ending — portal
  access off and a goodbye email. So the webhook acts only on:
    · a Club subscription (ours by metadata or price, or Coworks' own
      "Club Membership" product — isClubSubscription), or the one recorded
      as the member's (stripeSubscriptionId);
    · our mailbox subscriptions (metadata.kind "mailbox");
    · our one-off invoices (metadata.kind "one_off");
    · checkouts we created (metadata.plan).
  Everything else is acknowledged and ignored.
*/
/**
 * Stripe webhook — the only thing that promotes an applicant to a member.
 *
 * The client-side success redirect deliberately does NOT create the member:
 * someone can close the tab before it fires, or hit /welcome directly. Stripe
 * is the source of truth for whether money moved, so the roster is written
 * from here and nowhere else.
 */

// Stripe signs the EXACT bytes it sent. Next parses nothing here as long as we
// read the body with `.text()` — using `.json()` would reformat the payload and
// every signature check would fail.
export async function POST(request: Request) {
  // View-only billing (lib/stripe/server.ts) acts on nothing: the read-only
  // key can't re-read the events of the account that sent them, and this
  // copy mustn't write billing state. Acknowledged so nothing retries.
  if (stripeViewOnly()) return NextResponse.json({ received: true, viewOnly: true });
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) {
    console.error("[stripe] STRIPE_WEBHOOK_SECRET is not set.");
    return NextResponse.json({ error: "Not configured." }, { status: 500 });
  }

  const signature = request.headers.get("stripe-signature");
  if (!signature) {
    return NextResponse.json({ error: "Missing signature." }, { status: 400 });
  }

  const payload = await request.text();

  let event: Stripe.Event;
  try {
    // The async variant uses the platform's WebCrypto, which works on every
    // runtime this might deploy to.
    event = await getStripe().webhooks.constructEventAsync(
      payload,
      signature,
      secret,
    );
  } catch (error) {
    // A bad signature is either a misconfigured endpoint secret or someone
    // POSTing forged events at a public URL. Never process it.
    console.error("[stripe] signature verification failed", error);
    return NextResponse.json({ error: "Invalid signature." }, { status: 400 });
  }

  // ONCE PER EVENT. Stripe redelivers (a slow response, a retry), and the
  // handlers below send email — so each event is CLAIMED before any work
  // (lib/stripe/webhook-claim.ts): a delivery already handled is acknowledged
  // and skipped, and one arriving WHILE another runs is told to come back
  // later. A failure releases the claim, so Stripe's retry still runs it.
  const seen = getAdminDb().collection(COLLECTIONS.stripeEvents).doc(event.id);
  let claim: Claim;
  try {
    claim = await claimEvent(seen, event.type);
  } catch (error) {
    console.error("[stripe] couldn't record the event; asking Stripe to retry", error);
    return NextResponse.json({ error: "Temporarily unavailable." }, { status: 503 });
  }
  if (claim === "duplicate") return NextResponse.json({ received: true, duplicate: true });
  if (claim === "in_flight") return NextResponse.json({ error: "Already being handled." }, { status: 409 });

  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const session = event.data.object;
        if (session.mode !== "subscription") break;
        // Only checkouts this site created (they carry the plan) — never one from Coworks.
        if (!session.metadata?.plan) break;
        await handleCheckoutCompleted(session);
        break;
      }

      case "customer.subscription.updated":
      case "customer.subscription.deleted":
      case "customer.subscription.paused":
      case "customer.subscription.resumed": {
        // RE-READ, don't trust the event's copy: an endpoint can be on an older
        // Stripe API version (the sandbox's default is 2017), where a
        // subscription carries no item-level period end. Retrieving it with
        // the SDK returns it in the version this code is written against.
        // (A canceled subscription can still be retrieved.)
        const sub = await getStripe().subscriptions.retrieve(event.data.object.id);
        // Canceled or kept from this site's admin (or the member's undo), as
        // opposed to anything Coworks did to a plan it runs (lib/stripe/link.ts).
        const before = (event.data.previous_attributes ?? {}) as Partial<Stripe.Subscription>;
        const decidedHere = isCanceledHere(sub) || KEPT_HERE in (before.metadata ?? {});
        const member = await syncSubscription(sub, decidedHere);
        if (member) await subscriptionEmails(event, member, sub);
        break;
      }

      // A payment went through — the receipt, and the date on the record.
      case "invoice.paid": {
        await invoicePaid(await getStripe().invoices.retrieve(event.data.object.id!));
        break;
      }

      // A payment failed — tell the member, with the way to fix it.
      case "invoice.payment_failed": {
        await invoiceFailed(await getStripe().invoices.retrieve(event.data.object.id!));
        break;
      }

      default:
        // Everything else is acknowledged and ignored. Returning a non-2xx for
        // an event type we don't handle would make Stripe retry it forever.
        break;
    }
  } catch (error) {
    // A 500 tells Stripe to retry with backoff, which is what we want for a
    // transient Firestore failure — the alternative is a paying customer who
    // never lands on the roster.
    console.error(`[stripe] handler failed for ${event.type}`, error);
    await releaseEvent(seen);
    return NextResponse.json({ error: "Handler failed." }, { status: 500 });
  }

  await markHandled(seen, event.type);
  return NextResponse.json({ received: true });
}

/*
  FIND THE MEMBER BEFORE CREATING ONE.

  The webhook used to key every member doc by the Stripe customer id and look
  nowhere else. Members now also arrive from the admin ("Add a member") and
  Geekdom's CSV, with auto ids and no Stripe customer yet — so the first time
  one of them paid, checkout would have made a SECOND record for the same
  person, with a fresh join date and a second welcome email.

  So, in order: the doc keyed by the customer id (everything the webhook
  created before this change), then any doc whose `stripeCustomerId` FIELD
  matches, then — at checkout only — the member with that email, which is how
  an admin-added member is linked to Stripe the first time they pay. Only
  when all three miss is a new doc created, keyed by the customer id as
  before, so redelivered events stay idempotent.
*/
async function findMember(customerId: string, email?: string) {
  const col = getAdminDb().collection(COLLECTIONS.members);
  const byId = col.doc(customerId);
  const snap = await byId.get();
  if (snap.exists) return { ref: byId, existing: snap };

  const byField = await col.where("stripeCustomerId", "==", customerId).limit(1).get();
  if (!byField.empty) return { ref: byField.docs[0].ref, existing: byField.docs[0] };

  if (email) {
    const byEmail = await col.where("email", "==", email).limit(1).get();
    if (!byEmail.empty) return { ref: byEmail.docs[0].ref, existing: byEmail.docs[0] };
  }
  return { ref: byId, existing: null };
}

async function handleCheckoutCompleted(session: Stripe.Checkout.Session) {
  const customerId =
    typeof session.customer === "string"
      ? session.customer
      : session.customer?.id;

  if (!customerId) {
    console.error("[stripe] checkout session had no customer", session.id);
    return;
  }

  // The session's `subscription` is an id, not an object. Retrieve it so the
  // status and period end come from the subscription itself rather than being
  // guessed from the fact that checkout succeeded.
  const subscriptionId =
    typeof session.subscription === "string"
      ? session.subscription
      : session.subscription?.id;

  const subscription = subscriptionId
    ? await getStripe().subscriptions.retrieve(subscriptionId)
    : null;

  const email = (
    session.customer_details?.email ?? session.customer_email ?? ""
  )
    .trim()
    .toLowerCase();
  const name =
    session.metadata?.name || session.customer_details?.name || email;
  const applicationId = session.metadata?.applicationId || null;
  const planMeta = session.metadata?.plan;
  const plan: PlanId | undefined = PLAN_IDS.includes(planMeta as PlanId) ? (planMeta as PlanId) : undefined;

  const { ref, existing } = await findMember(customerId, email || undefined);
  const known = existing?.data() as MemberDoc | undefined;
  // A Team or Enterprise membership is a company's — carry it over from the application.
  const application = applicationId
    ? ((await getAdminDb().collection(COLLECTIONS.applications).doc(applicationId).get()).data() as ApplicationDoc | undefined)
    : undefined;
  const company = application?.company;

  const record: Partial<MemberDoc> = {
    // An existing member keeps the name staff gave them; Stripe's
    // cardholder name is often a spouse or a company.
    name: known?.name || name,
    email,
    applicationId: known?.applicationId ?? applicationId,
    stripeCustomerId: customerId,
    stripeSubscriptionId: subscription?.id ?? null,
    status: subscription ? toMemberStatus(subscription.status) : "inactive",
    currentPeriodEnd: subscription
      ? toTimestamp(periodEnd(subscription))
      : null,
    cancelAtPeriodEnd: subscription?.cancel_at_period_end ?? false,
    ...(plan ? { plan } : {}),
    ...(company && !known?.company ? { company } : {}),
    updatedAt: Timestamp.now(),
  };

  // joinedAt is set once and never overwritten — a member who cancels and
  // rejoins, or one added by staff before they first paid, keeps their
  // original join date on the roster.
  if (!existing) {
    record.joinedAt = Timestamp.now();
    record.source = "stripe";
  }

  await ref.set(record, { merge: true });
  // A former member who rejoins: their old exit reason no longer describes them.
  if (existing && subscription && staying(subscription)) await ref.update({ cancellation: FieldValue.delete() }).catch(() => undefined);
  // A returning owner's teammates come back with them.
  if (record.status) await syncTeamStatus(ref.id, record.status);
  // A Team (or Enterprise) checkout is an account: give it its team record (lib/teams.ts).
  if (plan === "team" || plan === "enterprise") await ensureTeamFor(ref.id, "Stripe").catch((e) => console.error("[stripe] team record", e));

  // The application they came through is now a membership — its history
  // shows "Paid", and its payment-link control goes away.
  if (applicationId) {
    await getAdminDb()
      .collection(COLLECTIONS.applications)
      .doc(applicationId)
      .set({ paidAt: Timestamp.now() }, { merge: true })
      .catch((e) => console.error("[stripe] couldn't mark application paid", applicationId, e));
  }

  // THE END OF THE APPLICATION WORKFLOW, in the activity log beside the
  // decisions that led here. Once: Stripe redelivers events, so only when
  // this application wasn't already paid, or (no application) this is a
  // new member. "Stripe" is the actor — no staff member did this.
  if ((application && !application.paidAt) || (!application && !existing)) {
    await logActivity(
      { email: "stripe", name: "Stripe" },
      {
        area: "members",
        action: "confirmed a payment from",
        label: `${record.name}${plan ? ` (${plan === "team" ? "Team" : plan === "enterprise" ? "Enterprise" : "Solo"})` : ""} — now a member`,
        href: applicationId ? `/portal/admin/applications/${applicationId}` : "/portal/admin/members",
      },
    );
  }

  // Welcome mail only on the first checkout. Stripe redelivers events, and a
  // member should not get "Welcome to Geekdom" twice.
  if (!existing && email) {
    // The branded welcome: sign in, fill in your profile, find your people.
    const mail = memberWelcomeEmail({ name });
    await sendSafely({ to: email, mail: mail });
  }
}

async function syncSubscription(subscription: Stripe.Subscription, decidedHere: boolean) {
  const customerId =
    typeof subscription.customer === "string"
      ? subscription.customer
      : subscription.customer.id;

  // A MAILBOX billed on its own (lib/stripe/extras.ts) is an add-on, never the
  // membership: it must not become the member's stripeSubscriptionId or set
  // their status. When it ends, the mailbox comes off their record.
  if (subscription.metadata?.kind === "mailbox") {
    if (subscription.status === "canceled" && subscription.metadata.memberId) {
      const mref = getAdminDb().collection(COLLECTIONS.members).doc(subscription.metadata.memberId);
      const m = (await mref.get()).data() as MemberDoc | undefined;
      if (m?.mailbox?.subscriptionId === subscription.id) await mref.update({ mailbox: FieldValue.delete(), updatedAt: Timestamp.now() });
    }
    return null;
  }

  // A Coworks plan MOVED to the site's own Club billing ("Move to Club
  // billing") is winding down on purpose: its "set to end" and "ended" are
  // not the member leaving. It changes nothing and emails no one.
  if (isMovedSubscription(subscription)) return null;
  // A subscription the site is changing on purpose right now — undoing a
  // Coworks move cancels one plan and restores another, and neither is the
  // member leaving or coming back. Quiet for a few minutes (stripe-actions.ts).
  const quiet = (await getAdminDb().collection(COLLECTIONS.stripeQuiet).doc(subscription.id).get()).data() as { until?: Timestamp } | undefined;
  if (quiet?.until && quiet.until.toMillis() > Date.now()) return null;

  const { ref, existing } = await findMember(customerId);

  // No member doc means checkout.session.completed hasn't landed yet — Stripe
  // does not guarantee event ordering. Creating a stub here would produce a
  // roster row with no name or email, so let the checkout handler create it
  // and have Stripe RETRY this one: throwing makes it a 500, and Stripe
  // redelivers with backoff. (It used to return quietly — a 200, so Stripe
  // never retried and the update was lost.)
  //
  // Only for OUR subscriptions (checkout stamps `plan` in their metadata) and
  // never for one that has ended: a subscription from another app on the
  // same Stripe account, or a deleted customer's, would otherwise be retried
  // for days. Those are acknowledged and skipped.
  if (!existing) {
    const ours = Boolean(subscription.metadata?.plan);
    if (ours && subscription.status !== "canceled") {
      throw new Error(`subscription event before checkout for customer ${customerId}`);
    }
    return null;
  }

  // A Coworks plan on a linked member (Community Membership and the like) is
  // not their membership: it mustn't set their status, replace their Club
  // subscription, or send a membership email when staff end it in the move.
  const known = existing.data() as MemberDoc;
  if (subscription.id !== known.stripeSubscriptionId && !(await isClubSubscriptionLive(subscription))) return null;

  // A CLUB PLAN COWORKS STILL RUNS (lib/stripe/link.ts): mirror it, quietly.
  // Billing stays in Coworks until staff move each member, so Coworks sends
  // the receipts and the card-declined notes — the site sends nothing — and
  // a Coworks plan ending is NOT proof the member left (a failed card, a
  // Coworks mix-up): the status stays and staff see "Club billing ended",
  // exactly as the pre-launch refresh did (lib/stripe/refresh.ts). Returning
  // null skips subscriptionEmails. A cancel or keep DECIDED HERE is the
  // exception: it takes the ordinary path below, emails and all.
  if (!decidedHere && (await isCoworksClubSubscription(subscription))) {
    const live = subscription.status === "active" || subscription.status === "trialing" || subscription.status === "past_due";
    if (live) {
      const status = toMemberStatus(subscription.status);
      await ref.set(
        {
          stripeSubscriptionId: subscription.id,
          status,
          currentPeriodEnd: toTimestamp(periodEnd(subscription)),
          cancelAtPeriodEnd: subscription.cancel_at_period_end,
          billingEnded: null,
          updatedAt: Timestamp.now(),
        },
        { merge: true },
      );
      await syncTeamStatus(ref.id, status);
    } else if (!known.stripeSubscriptionId || known.stripeSubscriptionId === subscription.id) {
      const at = subscription.ended_at ? new Date(subscription.ended_at * 1000).toISOString() : new Date().toISOString();
      await ref.set(
        {
          stripeSubscriptionId: null,
          currentPeriodEnd: null,
          cancelAtPeriodEnd: false,
          billingEnded: { at, subscriptionId: subscription.id, seenAt: new Date().toISOString() },
          updatedAt: Timestamp.now(),
        },
        { merge: true },
      );
    }
    return null;
  }

  const status = toMemberStatus(subscription.status);
  await ref.set(
    {
      stripeSubscriptionId: subscription.id,
      status,
      currentPeriodEnd: toTimestamp(periodEnd(subscription)),
      cancelAtPeriodEnd: subscription.cancel_at_period_end,
      // Staying (or back) — an old exit reason no longer describes them.
      ...(staying(subscription) ? { cancellation: FieldValue.delete() } : {}),
      updatedAt: Timestamp.now(),
    },
    { merge: true },
  );
  // The owner's status is the team's: past due, canceled or paused, the
  // teammates follow (lib/team.ts).
  await syncTeamStatus(ref.id, status);
  return { ...(existing.data() as MemberDoc), id: ref.id };
}

/*
  THE BILLING EMAILS (lib/email/member-templates.ts — Geekdom's brand, not
  Stripe's). Each fires on the change, not the state: "cancel at period
  end" switching ON sends the confirmation, switching OFF the welcome
  back, the subscription ending the goodbye. `previous_attributes` is how
  an updated event says what changed.
*/
/** A live subscription that isn't set to end — the member is staying. */
const staying = (sub: Stripe.Subscription) => (sub.status === "active" || sub.status === "trialing") && !sub.cancel_at_period_end;

const longDate = (d: Date | null) =>
  d ? new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", month: "long", day: "numeric", year: "numeric" }).format(d) : "";
const usd = (cents: number, currency = "usd") =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: currency.toUpperCase(), minimumFractionDigits: cents % 100 ? 2 : 0 }).format(cents / 100);

async function subscriptionEmails(event: Stripe.Event, member: MemberDoc & { id: string }, sub: Stripe.Subscription) {
  if (!member.email) return;
  const send = (m: Email) => sendSafely({ to: member.email, mail: m });

  if (event.type === "customer.subscription.deleted") {
    await send(membershipEndedEmail({ name: member.name }));
    // A team's people hear it too (lib/team-notify.ts) — a no-op without a team.
    await notifyTeammates(member.id, "ended");
    return;
  }
  if (event.type !== "customer.subscription.updated") return;
  const before = (event.data.previous_attributes ?? {}) as Partial<Stripe.Subscription>;
  if (!("cancel_at_period_end" in before) || before.cancel_at_period_end === sub.cancel_at_period_end) return;
  const end = longDate(periodEnd(sub));
  await send(sub.cancel_at_period_end ? cancellationConfirmedEmail({ name: member.name, endDate: end }) : welcomeBackEmail({ name: member.name, nextPayment: end }));
  await notifyTeammates(member.id, sub.cancel_at_period_end ? "ending" : "continues", end);
}

const customerOf = (inv: Stripe.Invoice) => (typeof inv.customer === "string" ? inv.customer : inv.customer?.id) ?? "";

/** The card an invoice was charged to (or tried), as "Visa •••• 4242". */
async function invoiceCard(inv: Stripe.Invoice): Promise<string> {
  try {
    const payments = await getStripe().invoicePayments.list({ invoice: inv.id!, limit: 1, expand: ["data.payment.payment_intent.payment_method"] });
    const pi = payments.data[0]?.payment?.payment_intent;
    const pm = pi && typeof pi !== "string" ? (pi.payment_method as Stripe.PaymentMethod | string | null) : null;
    const c = cardOf(pm);
    return c ? `${c.brand} •••• ${c.last4}` : "your card";
  } catch {
    return "your card";
  }
}

async function invoicePaid(inv: Stripe.Invoice) {
  if (!inv.amount_paid) return; // a $0 invoice (a trial, a full coupon) isn't a payment
  const { ref, existing } = await findMember(customerOf(inv));
  if (!existing) return; // checkout's own handler welcomes them; the receipt follows on the next one
  const m = existing.data() as MemberDoc;
  if (!(await isClubInvoice(inv, m))) return; // a Coworks charge — Coworks sends its own receipt
  await ref.set({ lastPaymentAt: Timestamp.now(), lastPaymentCents: inv.amount_paid, updatedAt: Timestamp.now() }, { merge: true });
  if (!m.email) return;
  // A Club plan Coworks still runs: the payment is on the record, and Coworks sends the receipt.
  if (await isCoworksClubInvoice(inv)) return;
  const mail = receiptEmail({
    name: m.name,
    amount: usd(inv.amount_paid, inv.currency),
    date: longDate(new Date(((inv.status_transitions?.paid_at ?? inv.created) || 0) * 1000)),
    card: await invoiceCard(inv),
    invoiceNumber: inv.number ?? "",
    item: receiptItem(inv),
  });
  await sendSafely({ to: m.email, mail: mail });
}

/** What a paid invoice was FOR, in the receipt's words: a one-off's description, a mailbox, or the membership. */
function receiptItem(inv: Stripe.Invoice): string {
  if (inv.metadata?.kind === "one_off") return inv.description || "Invoice";
  if (inv.parent?.subscription_details?.metadata?.kind === "mailbox") return "Mailbox";
  // A mailbox added mid-month rides the Club subscription: its first, partial
  // charge is a subscription_update invoice whose charged lines are the
  // MAILBOX PRICE. (A subscription line's metadata is the subscription's, not
  // the item's, so the price is what identifies it.)
  const mailboxPrice = env(process.env.STRIPE_PRICE_MAILBOX);
  const lines = (inv.lines?.data ?? []).filter((l) => l.amount > 0);
  const priceOf = (l: (typeof lines)[number]) => {
    const p = l.pricing?.price_details?.price;
    return typeof p === "string" ? p : (p?.id ?? null);
  };
  if (mailboxPrice && inv.billing_reason === "subscription_update" && lines.length && lines.every((l) => priceOf(l) === mailboxPrice)) return "Mailbox · the rest of this month";
  return "Club membership";
}

async function invoiceFailed(inv: Stripe.Invoice) {
  // A one-off charge that's declined is reported to the admin who made it, and stays open to pay in the portal —
  // "your membership payment didn't go through" would be the wrong email.
  if (inv.metadata?.kind === "one_off") return;
  const { existing } = await findMember(customerOf(inv));
  if (!existing) return;
  const m = existing.data() as MemberDoc;
  if (!m.email) return;
  if (!(await isClubInvoice(inv, m))) return; // a Coworks charge failing is Coworks' to tell them
  if (await isCoworksClubInvoice(inv)) return; // so is a Club plan Coworks still runs
  // The subscription's own update event moves them to past due; this is the email.
  const mail = paymentFailedEmail({ name: m.name, amount: usd(inv.amount_due, inv.currency), card: await invoiceCard(inv) });
  await sendSafely({ to: m.email, mail: mail });
}

function toTimestamp(date: Date | null): Timestamp | null {
  return date ? Timestamp.fromDate(date) : null;
}
