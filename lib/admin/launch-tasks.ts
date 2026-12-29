import "server-only";

import { unstable_cache } from "next/cache";
import type { Timestamp } from "firebase-admin/firestore";
import { dataKey, getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { listMembers } from "@/lib/admin/queries";
import { loginStates } from "@/lib/admin/member-logins";
import { coworksMove } from "@/lib/admin/coworks-move";
import { env } from "@/lib/env";

/*
  LAUNCH TASKS (Jesse, December 28, 2026: the sidebar "seems really busy…
  do a better job of flagging the things that are temporary"). The jobs that
  END — invite everyone, get them set up, settle the odd cases, move billing
  off Coworks — in one place with progress, instead of links that look as
  permanent as Members. The sidebar link, its count and the Overview row
  all go away by themselves when nothing is left.

  TEMPORARY. When it's all done, delete together: this file,
  app/portal/admin/launch, components/admin/launch-tasks.tsx,
  lib/admin/launch-actions.ts, the `launch` bits of portal-shell.tsx, the
  Overview row (LaunchRow), and Move from Coworks (its own note says what).

  WHO COUNTS: members who were here AT LAUNCH. Someone who joins in March
  gets the ordinary welcome; they mustn't reopen a finished task.
*/
const LAUNCHED = Date.parse("2026-12-29T06:00:00Z"); // midnight Central after launch day
const CURRENT = ["active", "trialing", "past_due"];

export type LaunchTaskId = "invite" | "setup" | "special" | "move";
/** People tasks can be closed by hand (a few members may never finish). Billing ones can't: closing wouldn't move anyone. */
export const CLOSABLE: readonly LaunchTaskId[] = ["invite", "setup"];

export interface LaunchTask {
  id: LaunchTaskId;
  title: string;
  /** Null when Stripe couldn't be read. */
  left: number | null;
  /** "12 of 77 invited" — null where a fraction says nothing. */
  of: { done: number; total: number } | null;
  detail: string;
  href: string;
  cta: string;
  /** Closed by hand, by whom. */
  closed: { by: string; at: string } | null;
  done: boolean;
}

/** The billing steps: a slow Stripe read, so cleared only by what changes billing or whose it is. */
export const LAUNCH_TAG = "launch-tasks";
/** The people steps: our own data, quick. Cleared by any member edit or invitation. */
export const LAUNCH_PEOPLE_TAG = "launch-people";
export const launchRef = () => getAdminDb().collection(COLLECTIONS.settings).doc("launchTasks");

type Closed = Partial<Record<LaunchTaskId, { by: string; at: Timestamp } | null>>;
const people = (n: number) => `${n} ${n === 1 ? "member" : "members"}`;

/** Invited, and set up — from the members and their logins. */
export async function peopleTasks(): Promise<LaunchTask[]> {
  const [members, logins, doc] = await Promise.all([listMembers(), loginStates(), launchRef().get()]);
  const closedDoc = (doc.data()?.closed ?? {}) as Closed;
  const closed = (id: LaunchTaskId) => (closedDoc[id] ? { by: closedDoc[id]!.by, at: closedDoc[id]!.at.toDate().toISOString() } : null);
  const cohort = members.filter((m) => CURRENT.includes(m.status) && (!m.joinedAt || Date.parse(m.joinedAt) < LAUNCHED));
  const signedIn = (email: string) => logins.get(email.toLowerCase())?.state === "active";
  const uninvited = cohort.filter((m) => !m.portalInvitedAt && !signedIn(m.email)).length;
  // ANY version of the terms: publishing new ones later mustn't reopen the launch.
  const ready = cohort.filter((m) => m.onboarding.welcomedAt && m.terms).length;
  const never = cohort.filter((m) => !signedIn(m.email)).length;
  const task = (t: Omit<LaunchTask, "closed" | "done">): LaunchTask => ({ ...t, closed: closed(t.id), done: t.left === 0 || Boolean(closed(t.id)) });
  const total = cohort.length;
  return [
    task({
      id: "invite",
      title: "Invite members to the portal",
      left: uninvited,
      of: { done: total - uninvited, total },
      detail: uninvited ? `${people(uninvited)} to invite. Management sends them, up to 40 at a time.` : "Everyone has been invited.",
      href: "/portal/admin/members/invitations",
      cta: "Send invitations",
    }),
    task({
      id: "setup",
      title: "Members finish setting up",
      left: total - ready,
      of: { done: ready, total },
      detail:
        total - ready
          ? [never && `${never} haven't signed in yet`, total - ready - never > 0 && `${total - ready - never} signed in but didn't finish`].filter(Boolean).join(" · ")
          : "Everyone has a profile and has agreed to the terms.",
      href: "/portal/admin/members?view=never",
      cta: "See who hasn't signed in",
    }),
  ];
}

/** The odd cases, and the move — read live from Stripe (lib/admin/coworks-move.ts), so a few seconds. */
export async function billingTasks(): Promise<LaunchTask[]> {
  const c = await coworksMove().catch((e) => {
    console.error("[launch] couldn't read Coworks billing", e);
    return null;
  });
  const special = c ? c.conversation.length + c.decision.length : null;
  const onCoworks = c ? c.ready.length + special! : null;
  const total = c ? onCoworks! + c.moved.length : 0;
  return [
    {
      id: "special",
      title: "Decide the special cases",
      left: special,
      of: null,
      detail: !c ? "Couldn't read Stripe just now." : special ? `${people(special)} can't simply be moved: a discount, no card, or a different plan. Each one says why.` : "Nobody needs a decision.",
      href: "/portal/admin/coworks#need-an-answer",
      cta: "See each one",
      closed: null,
      done: special === 0,
    },
    {
      id: "move",
      title: "Move billing from Coworks",
      left: onCoworks,
      of: c ? { done: c.moved.length, total } : null,
      detail: !c ? "Couldn't read Stripe just now." : onCoworks ? `${c.ready.length} ready to move. Management moves them, from mid-January.` : "Nobody is left on Coworks.",
      href: "/portal/admin/coworks",
      cta: "Move from Coworks",
      closed: null,
      done: onCoworks === 0,
    },
  ];
}

/**
 * For the sidebar and the Overview, on every admin page: at most 5 minutes
 * old, refreshed at once by what changes it (updateTag). Counts only — the
 * Move page always reads live. Null if it can't be worked out: the link
 * stays, without a number.
 */
export async function launchSummary(): Promise<LaunchTask[] | null> {
  const mode = env(process.env.STRIPE_SECRET_KEY)?.startsWith("sk_test_") ? "test" : "live";
  try {
    const people = unstable_cache(peopleTasks, [dataKey("launch-people")], { revalidate: 300, tags: [LAUNCH_PEOPLE_TAG] });
    const billing = unstable_cache(
      async () => {
        const tasks = await billingTasks();
        // Thrown, not cached: a moment's Stripe trouble shouldn't show for 5 minutes.
        if (tasks.some((t) => t.left === null)) throw new Error("Stripe unreadable");
        return tasks;
      },
      [dataKey("launch-billing"), mode],
      { revalidate: 300, tags: [LAUNCH_TAG] },
    );
    return (await Promise.all([people(), billing()])).flat();
  } catch (e) {
    console.error("[launch] no summary", e instanceof Error ? e.message : e);
    return null;
  }
}
