"use server";

import { refresh, updateTag } from "next/cache";
import { LAUNCH_PEOPLE_TAG, LAUNCH_TAG } from "@/lib/admin/launch-tasks";
import { MONEY_TAG } from "@/lib/stripe/money";
import { toMember } from "@/lib/admin/queries";
import type { Member } from "@/lib/admin/types";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import * as z from "zod";
import { requireAdmin } from "@/lib/auth/session";
import { can, MANAGEMENT_ONLY_MESSAGE } from "@/lib/auth/roles";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS, type MemberDoc } from "@/lib/firebase/collections";
import { fieldErrors } from "@/lib/validation/schemas";
import { fromCentral } from "@/lib/content/dates";
import { ensureLogin } from "@/lib/admin/member-logins";
import type { ActionResult } from "@/lib/content/types";
import { logActivity } from "@/lib/admin/activity";
import { addTeammate, getTeam, removeTeammate, syncTeamStatus } from "@/lib/team";
import { ensureTeamFor, joinTeam } from "@/lib/teams";
import { notifyTeammates } from "@/lib/team-notify";
import { hasTeam, PLAN_IDS } from "@/lib/membership";
import { applyPerks, readPerkTags } from "@/lib/perks-server";
import { isPerk } from "@/lib/perks";
import { EXIT_NOTE_MAX, EXIT_REASON_IDS, type Cancellation } from "@/lib/membership-exit";
import { sendSafely } from "@/lib/email/resend";
import { membershipActiveAgainEmail, membershipEndedEmail, membershipPausedEmail } from "@/lib/email/member-templates";

/*
  "ADD A MEMBER" AND EDITING ONE, from /portal/admin/members.

  A Geekdom membership is one person, so a member is one record and one
  Firebase account. Adding a member writes the record AND creates the login
  (no email is sent — they sign in at /sign-in with a link to this address),
  which is what lets them in once self sign-up is turned off in Firebase.

  The record's id is an auto id that never changes. Email and the Stripe
  customer id are fields, looked up by value — renaming someone or fixing a
  typo in their email can't detach their history (next-angels keys members
  by name and has to warn about exactly that).

  Deactivating is a status, not a delete: `canceled` or `inactive` removes
  portal access on the member's next request (lib/auth/session.ts resolves
  the role every time) and keeps their record, notes and history.
*/

/** The statuses staff can set. `past_due` and `trialing` only come from Stripe. */
const ADMIN_STATUSES = ["active", "inactive", "canceled"] as const;
/** What a save may CARRY: a Stripe-set status comes back unchanged with an edit to anything else. */
const ANY_STATUS = [...ADMIN_STATUSES, "past_due", "trialing"] as const;

const memberSchema = z.object({
  id: z.string().optional(),
  name: z
    .string({ error: "Add the member's name." })
    .trim()
    .min(2, "Add the member's name.")
    .max(120, "Keep the name under 120 characters."),
  email: z
    .email({ error: "Add a valid email — it's the one they'll sign in with." })
    .trim()
    .toLowerCase(),
  status: z.enum(ANY_STATUS, { error: "Pick a status." }),
  year: z.string({ error: "Add the date they joined." }).regex(/^\d{4}$/, "Add the date they joined."),
  month: z.string({ error: "Add the date they joined." }).regex(/^\d{2}$/, "Add the date they joined."),
  day: z.string({ error: "Add the date they joined." }).regex(/^\d{2}$/, "Add the date they joined."),
  tags: z
    .array(z.string().trim().min(1).max(40))
    .max(20)
    .transform((t) => [...new Set(t.map((x) => x.toLowerCase()))].sort()),
  notes: z.string().trim().max(4000, "Keep notes under 4,000 characters."),
  plan: z.enum(PLAN_IDS, { error: "Pick a plan." }).default("solo"),
  company: z.string().trim().max(160).default(""),
  // When the status changes (a member not billed through Stripe): why, and
  // whether to email them — the exit survey's reasons (lib/membership-exit.ts).
  exitReason: z.enum(EXIT_REASON_IDS).nullable().default(null),
  exitNote: z.string().trim().max(EXIT_NOTE_MAX).default(""),
  notify: z.boolean().default(true),
  // THE TEAM DROPDOWN (lib/teams.ts): the team they should be on, "" for none.
  // Undefined leaves it as it is (adding a member, or an owner).
  teamId: z.string().max(64).optional(),
});

export type MemberInput = z.input<typeof memberSchema>;

/** `member` is the record as saved, so the slide-out shows it at once instead of waiting for the page to re-read. */
export async function saveMember(input: MemberInput): Promise<ActionResult & { member?: Member }> {
  const user = await requireAdmin();
  const parsed = memberSchema.safeParse(input);
  if (!parsed.success) return { ok: false, fieldErrors: fieldErrors(parsed.error) };
  const { id, year, month, day, exitReason, exitNote, notify, teamId, ...data } = parsed.data;

  // Noon Central, not midnight UTC — midnight UTC is the previous evening
  // here, and the profile would show the day before they joined.
  const joined = fromCentral(year, month, day, "12:00");
  if (!joined) return { ok: false, fieldErrors: { day: "That date doesn't exist." } };
  if (Date.parse(joined) > Date.now() + 86_400_000) {
    return { ok: false, fieldErrors: { day: "The join date can't be in the future." } };
  }

  const col = getAdminDb().collection(COLLECTIONS.members);
  const ref = id ? col.doc(id) : col.doc();
  const before = id ? ((await ref.get()).data() as MemberDoc | undefined) : undefined;
  if (id && !before) return { ok: false, error: "That member no longer exists. Refresh the page." };
  // Past due and trialing are Stripe's to set. Refusing them outright (until
  // December 28, 2026) meant no edit to such a member could be saved at all.
  if (!(ADMIN_STATUSES as readonly string[]).includes(data.status) && before?.status !== data.status) {
    return { ok: false, error: "Their status changed while this was open. Refresh the page and try again." };
  }

  // One person, one membership: no two records may share an email.
  if (!before || before.email !== data.email) {
    const clash = await col.where("email", "==", data.email).limit(1).get();
    if (!clash.empty && clash.docs[0].id !== ref.id) {
      return {
        ok: false,
        fieldErrors: { email: `${clash.docs[0].data().name} already has a membership under this email.` },
      };
    }
  }

  // STAFF EDIT THE RECORD; MANAGEMENT CHANGES THE MEMBERSHIP (lib/auth/roles.ts,
  // `members.money`): pausing, canceling or reactivating, the plan, and any
  // tag that carries complimentary time (it pauses their Stripe billing).
  const defs = await readPerkTags();
  // TAGS ARE CREATED IN TAGS & PERKS, never here: a new tag must be one of
  // its definitions. One the member already carries (from before the rule)
  // may stay.
  const undefinedTag = data.tags.find((t) => !(before?.tags ?? []).includes(t) && !defs.some((d) => d.name === t));
  if (undefinedTag) return { ok: false, error: "Tags are created in Tags & perks.", fieldErrors: { tags: `"${undefinedTag}" isn't a tag yet — create it in Tags & perks first.` } };

  if (!can(user.role, "members.money")) {
    const perks = new Set(defs.filter(isPerk).map((t) => t.name));
    const had = new Set(before?.tags ?? []);
    const has = new Set(data.tags);
    const perkChanged = [...perks].some((t) => had.has(t) !== has.has(t));
    const errors: Record<string, string> = {};
    if (before && before.status !== data.status) errors.status = MANAGEMENT_ONLY_MESSAGE;
    if (before && !before.teamOwnerId && (before.plan ?? "solo") !== data.plan) errors.plan = MANAGEMENT_ONLY_MESSAGE;
    if (before && teamId !== undefined && teamId !== (before.teamId ?? "") && !(before.teamId && !before.teamOwnerId)) errors.teamId = MANAGEMENT_ONLY_MESSAGE;
    if (perkChanged) errors.tags = `Complimentary tags pause billing. ${MANAGEMENT_ONLY_MESSAGE}`;
    if (Object.keys(errors).length) return { ok: false, error: MANAGEMENT_ONLY_MESSAGE, fieldErrors: errors };
  }

  // A TEAMMATE MOVED TO ANOTHER PLAN without a team picked would come off their
  // team — and lose their membership — by accident. Leaving is Solo, said plainly.
  if (before?.teamOwnerId && teamId === "" && data.plan !== "solo") {
    return { ok: false, fieldErrors: { teamId: "Pick which team they're on — or set the plan to Solo to take them off their team." } };
  }

  // AN OWNER'S PLAN IS THEIR TEAM'S: it changes on the team (Members → Teams),
  // where everyone on it follows.
  if (before?.teamId && !before.teamOwnerId && (before.plan ?? "solo") !== data.plan) {
    return { ok: false, fieldErrors: { plan: "They pay for a team — change the plan on the team, in Members → Teams." } };
  }

  // A Stripe-billed member's status is Stripe's: the webhook would overwrite
  // an edit here on the next billing event, so don't pretend otherwise.
  const status =
    before?.stripeSubscriptionId && before.status !== data.status
      ? before.status
      : data.status;

  // Record<…, unknown>, not Partial<MemberDoc>: a cleared company is a
  // FieldValue.delete(), which isn't a string.
  const record: Record<string, unknown> = {
    name: data.name,
    email: data.email,
    status,
    tags: data.tags,
    notes: data.notes,
    // A teammate's plan is their team's; staff change it on the owner.
    ...(before?.teamOwnerId ? {} : { plan: data.plan }),
    // A team's people carry the TEAM's name as their company (lib/teams.ts); it changes on the team.
    ...(before?.teamId ? {} : data.company ? { company: data.company } : before?.company ? { company: FieldValue.delete() } : {}),
    joinedAt: Timestamp.fromDate(new Date(joined)),
    // A person decided (lib/stripe/refresh.ts's "Club billing ended"): the flag has done its job.
    ...(before?.billingEnded && before.status !== status ? { billingEnded: null } : {}),
    updatedAt: Timestamp.now(),
  };
  if (!before) {
    Object.assign(record, {
      source: "admin",
      stripeCustomerId: null,
      stripeSubscriptionId: null,
      currentPeriodEnd: null,
      cancelAtPeriodEnd: false,
    } satisfies Partial<MemberDoc>);
  }
  // WHY IT ENDED, when staff pause or cancel (a Stripe member's is set by
  // cancelClubBilling instead); reactivating clears it.
  const statusChanged = Boolean(before) && before!.status !== status;
  if (statusChanged && (status === "inactive" || status === "canceled")) {
    record.cancellation = { by: user.name || user.email, how: "status", reason: exitReason, note: exitNote, at: new Date().toISOString() } satisfies Cancellation;
  } else if (statusChanged && status === "active") {
    record.cancellation = FieldValue.delete();
  }
  await ref.set(record, { merge: true });

  // TELL THEM (on by default; staff can untick it): a status change with no
  // email left an Enterprise or complimentary member locked out without a word.
  let mailNote: string | null = null;
  if (statusChanged && notify) {
    const mail =
      status === "canceled"
        ? membershipEndedEmail({ name: data.name })
        : status === "inactive"
          ? membershipPausedEmail({ name: data.name })
          : status === "active"
            ? membershipActiveAgainEmail({ name: data.name })
            : null;
    if (mail) {
      const sent = await sendSafely({ to: data.email, mail: mail });
      mailNote = sent ? "We've emailed them." : "The email to them didn't send.";
    }
  }

  // The login follows the email. Created for a new member; moved when an
  // email is corrected, so the person keeps one account.
  const login = await ensureLogin(data.email, data.name, before?.email);

  // An OWNER's status is their team's (lib/team.ts) — and the team hears
  // about it, under the same "email them" switch (lib/team-notify.ts).
  if (!before?.teamOwnerId && hasTeam(data.plan)) {
    await syncTeamStatus(ref.id, status);
    if (statusChanged && notify) {
      const change = status === "canceled" ? "ended" : status === "inactive" ? "paused" : status === "active" ? "back" : null;
      if (change) await notifyTeammates(ref.id, change);
    }
  }

  // MANAGEMENT MOVED A MEMBER TO TEAM OR ENTERPRISE: they pay for an account
  // now, so it gets its team record, named after their company.
  // Only when they're NOT joining someone else's team in the same save — picking
  // a team and a Team plan together used to make them an owner first, and then
  // joinTeam refused them ("pays for their own team").
  if (!before?.teamOwnerId && hasTeam(data.plan) && status === "active" && !teamId) await ensureTeamFor(ref.id, user.name || user.email);

  // THE TEAM DROPDOWN: on a team, moved to another, or taken off one.
  let teamNote: string | null = null;
  if (before && teamId !== undefined && !(before.teamId && !before.teamOwnerId) && teamId !== (before.teamId ?? "")) {
    if (teamId) {
      const res = await joinTeam(ref.id, teamId);
      if (!res.ok) return { ok: false, error: `Saved, but ${res.error}`, fieldErrors: { teamId: res.error } };
      teamNote = res.message;
      await logActivity(user, { area: "members", action: "added to a team", label: data.name, href: "/portal/admin/members" });
    } else if (before.teamOwnerId) {
      const res = await removeTeammate(before.teamOwnerId, ref.id);
      if (!res.ok) return { ok: false, error: `Saved, but ${res.error}` };
      teamNote = `${data.name} is off the team, and their membership has ended.`;
      await logActivity(user, { area: "members", action: "removed from a team", label: data.name, href: "/portal/admin/members" });
    }
  }

  // A PERK TAG added or removed (lib/perks-server.ts): start or end a
  // complimentary period, pausing or resuming their Stripe billing.
  let perkNote: string | null = null;
  try {
    perkNote = await applyPerks(ref, before, data.tags, user.name || user.email);
  } catch (e) {
    perkNote = `Saved, but the complimentary period couldn't be set: ${e instanceof Error ? e.message : "try again"}.`;
  }
  if (perkNote) {
    await logActivity(user, { area: "members", action: "updated the complimentary membership of", label: data.name, href: "/portal/admin/members" });
  }

  const STATUS_WORD: Partial<Record<string, string>> = { inactive: "paused", canceled: "canceled", active: "reactivated" };
  await logActivity(user, {
    area: "members",
    action: !before ? "added" : before.status !== status ? (STATUS_WORD[status] ?? `set to ${status}`) : "edited",
    label: data.name,
    href: "/portal/admin/members",
  });

  updateTag(LAUNCH_PEOPLE_TAG);
  // Stripe is read again only when this could change what's billed or whose it
  // is. A note, a name or a label tag can't (lib/stripe/money.ts, MONEY_TAG).
  if (perkNote) updateTag(MONEY_TAG);
  const planChanged = Boolean(before) && !before!.teamOwnerId && (before!.plan ?? "solo") !== data.plan;
  if (perkNote || !before || statusChanged || teamNote || planChanged) updateTag(LAUNCH_TAG);
  refresh();
  if (!login.ok) {
    return { ok: false, error: `Saved, but their sign-in couldn't be set up: ${login.error}` };
  }
  const note = [teamNote, perkNote, mailNote].filter(Boolean).join(" ");
  const saved = (await ref.get()).data() as MemberDoc;
  return { ok: true, id: ref.id, member: toMember(ref.id, saved), ...(note ? { note } : {}) };
}

/** "Create login" for a member who has none (e.g. one Stripe created before logins existed). */
export async function createMemberLogin(id: string): Promise<ActionResult> {
  const user = await requireAdmin();
  if (typeof id !== "string" || !id) return { ok: false, error: "Missing member." };
  const doc = await getAdminDb().collection(COLLECTIONS.members).doc(id).get();
  const m = doc.data() as MemberDoc | undefined;
  if (!m) return { ok: false, error: "That member no longer exists." };
  const login = await ensureLogin(m.email, m.name);
  if (login.ok) await logActivity(user, { area: "members", action: "set up a sign-in for", label: m.name, href: "/portal/admin/members" });
  refresh();
  return login.ok ? { ok: true } : { ok: false, error: login.error };
}

/*
  STAFF MANAGE A TEAM from the owner's slide-out on Members — the same
  rules as the owner's own Profile → Your team (lib/team.ts).
*/
export async function addTeammateForOwner(ownerId: string, input: { name: string; email: string }) {
  const user = await requireAdmin();
  if (typeof ownerId !== "string" || !ownerId) return { ok: false as const, error: "Missing member." };
  const res = await addTeammate(ownerId, { name: String(input?.name ?? ""), email: String(input?.email ?? "") });
  if (res.ok) {
    await logActivity(user, { area: "members", action: "added to a team", label: String(input.name), href: "/portal/admin/members" });
    refresh();
  }
  return res;
}

export async function removeTeammateForOwner(ownerId: string, teammateId: string) {
  const user = await requireAdmin();
  if (typeof ownerId !== "string" || typeof teammateId !== "string") return { ok: false as const, error: "Missing member." };
  const res = await removeTeammate(ownerId, teammateId);
  if (res.ok) {
    await logActivity(user, { area: "members", action: "removed from a team", label: res.message.replace(" is off the team.", ""), href: "/portal/admin/members" });
    refresh();
  }
  return res;
}

/** The team an owner holds, for the Members slide-out. */
export async function teamForOwner(ownerId: string) {
  await requireAdmin();
  return typeof ownerId === "string" && ownerId ? getTeam(ownerId) : null;
}

