import "server-only";

import { Timestamp } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS, type MemberDoc } from "@/lib/firebase/collections";
import { getStripe, periodEnd, stripeViewOnly, toMemberStatus } from "@/lib/stripe/server";
import { summarize } from "@/lib/stripe/link";
import { logActivity } from "@/lib/admin/activity";
import { env } from "@/lib/env";

/*
  REFRESH FROM STRIPE (Jesse, December 2026). A linked member's record keeps a
  COPY of their Club billing — the subscription, its status, the next charge,
  whether it's set to cancel. Normally the webhook keeps the copy current; on
  a VIEW-ONLY copy (staging, until launch) the webhook stands down, so the
  copy stood still while Coworks kept billing (Dec 1: 15 renewals, three
  trials became paid, one Club plan was canceled).

  This re-reads Stripe (read only) and rewrites the copy:
    · a Club subscription → its id, status, period end and cancel flag;
    · the subscription on the record ENDED and no other Club one exists →
      the record stops pointing at it and gets `billingEnded`, but the
      STATUS STAYS: a lapsed Coworks plan isn't proof they've left, and
      canceling cuts access. A person decides (Members → "Club billing
      ended"; the Overview lists them).
  Writes only our records, never Stripe; no emails. Logged once per run that
  changes anything.

  RUNS ITSELF on a view-only copy: the Overview and Members start one after
  their response (next/server `after`) when the last run is over 20 hours
  old — Vercel's scheduled jobs don't run on preview deployments. A lock
  doc (`settings/stripeRefresh`) keeps two from running at once.
*/

const ACTIVE = new Set(["active", "trialing", "past_due"]);
const STALE_MS = 20 * 3600_000;
const LOCK_MS = 10 * 60_000;
const stateRef = () => getAdminDb().collection(COLLECTIONS.settings).doc("stripeRefresh");

export interface RefreshReport {
  checked: number;
  unchanged: number;
  updated: { name: string; what: string }[];
  ended: { name: string; what: string }[];
}

const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

export async function refreshLinkedMembers(opts: { write: boolean }): Promise<RefreshReport> {
  const stripe = getStripe();
  const col = getAdminDb().collection(COLLECTIONS.members);
  const docs = (await col.get()).docs.filter((d) => (d.data() as MemberDoc).stripeCustomerId);
  const report: RefreshReport = { checked: docs.length, unchanged: 0, updated: [], ended: [] };

  // A few at a time: 50-odd members, a handful of Stripe reads each.
  const queue = [...docs];
  async function worker() {
    for (let d = queue.shift(); d; d = queue.shift()) {
      const m = d.data() as MemberDoc;
      const c = await stripe.customers.retrieve(m.stripeCustomerId!).catch(() => null);
      if (!c || c.deleted) {
        report.unchanged++;
        continue;
      }
      const s = await summarize(c);
      const now = Timestamp.now();
      if (s.club) {
        const status = toMemberStatus(s.club.status);
        const end = periodEnd(s.club);
        const same =
          m.stripeSubscriptionId === s.club.id &&
          m.status === status &&
          day(m.currentPeriodEnd?.toDate() ?? null) === day(end) &&
          Boolean(m.cancelAtPeriodEnd) === s.club.cancel_at_period_end &&
          !m.billingEnded;
        if (same) {
          report.unchanged++;
          continue;
        }
        const changes = [
          m.stripeSubscriptionId !== s.club.id && "Club subscription",
          m.status !== status && `${m.status} → ${status}`,
          day(m.currentPeriodEnd?.toDate() ?? null) !== day(end) && `next charge ${day(end)}`,
          Boolean(m.cancelAtPeriodEnd) !== s.club.cancel_at_period_end && (s.club.cancel_at_period_end ? "set to cancel" : "no longer canceling"),
        ].filter(Boolean);
        report.updated.push({ name: m.name, what: changes.join(", ") || "billing back on" });
        if (opts.write)
          await d.ref.update({
            stripeSubscriptionId: s.club.id,
            status,
            currentPeriodEnd: end ? Timestamp.fromDate(end) : null,
            cancelAtPeriodEnd: s.club.cancel_at_period_end,
            billingEnded: null,
            updatedAt: now,
          });
        continue;
      }
      // No live Club subscription. Did the one on the record end?
      if (m.stripeSubscriptionId) {
        const old = await stripe.subscriptions.retrieve(m.stripeSubscriptionId).catch(() => null);
        if (!old || !ACTIVE.has(old.status)) {
          const at = old?.ended_at ? new Date(old.ended_at * 1000).toISOString() : now.toDate().toISOString();
          report.ended.push({ name: m.name, what: `Club billing ${old?.status ?? "gone"} on ${at.slice(0, 10)} · status kept: ${m.status}` });
          if (opts.write)
            await d.ref.update({
              stripeSubscriptionId: null,
              currentPeriodEnd: null,
              cancelAtPeriodEnd: false,
              billingEnded: { at, subscriptionId: m.stripeSubscriptionId, seenAt: now.toDate().toISOString() },
              updatedAt: now,
            });
          continue;
        }
      }
      report.unchanged++;
    }
  }
  await Promise.all(Array.from({ length: 5 }, worker));

  if (opts.write && (report.updated.length || report.ended.length)) {
    await logActivity(
      { email: "stripe", name: "Stripe refresh" },
      {
        area: "members",
        action: "refreshed billing for",
        label: [`${report.updated.length} updated`, report.ended.length && `${report.ended.length} with Club billing ended`].filter(Boolean).join(", "),
        href: report.ended.length ? "/portal/admin/members?view=billing_ended" : "/portal/admin/members",
      },
    );
  }
  return report;
}

/**
 * Start a refresh if this copy needs one (view-only billing) and the last is
 * over 20 hours old. Takes the lock in a transaction; never throws. Call it
 * from `after()`.
 */
export async function refreshIfStale(): Promise<void> {
  if (!stripeViewOnly() || !env(process.env.STRIPE_SECRET_KEY)) return;
  try {
    const db = getAdminDb();
    const go = await db.runTransaction(async (tx) => {
      const st = (await tx.get(stateRef())).data() as { lastRunAt?: Timestamp; runningSince?: Timestamp } | undefined;
      const now = Date.now();
      if (st?.lastRunAt && now - st.lastRunAt.toMillis() < STALE_MS) return false;
      if (st?.runningSince && now - st.runningSince.toMillis() < LOCK_MS) return false;
      tx.set(stateRef(), { runningSince: Timestamp.now() }, { merge: true });
      return true;
    });
    if (!go) return;
    const report = await refreshLinkedMembers({ write: true });
    await stateRef().set(
      { lastRunAt: Timestamp.now(), runningSince: null, last: { checked: report.checked, updated: report.updated.length, ended: report.ended.length } },
      { merge: true },
    );
  } catch (e) {
    console.error("[stripe refresh] failed", e);
    await stateRef().set({ runningSince: null }, { merge: true }).catch(() => undefined);
  }
}

/** Record a manual run, so the automatic one doesn't repeat it the same day. */
export async function markRefreshed(report: RefreshReport): Promise<void> {
  await stateRef().set({ lastRunAt: Timestamp.now(), runningSince: null, last: { checked: report.checked, updated: report.updated.length, ended: report.ended.length } }, { merge: true });
}
