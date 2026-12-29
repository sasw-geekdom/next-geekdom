"use server";

import { revalidatePath } from "next/cache";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { requireAdmin } from "@/lib/auth/session";
import { COLLECTIONS, type InquiryDoc } from "@/lib/firebase/collections";
import { sendSafely } from "@/lib/email/resend";
import { inquiryAcceptedEmail, inquiryDeclinedEmail } from "@/lib/email/inquiry-templates";
import { logActivity, REQUEST_AREAS } from "@/lib/admin/activity";
import { INQUIRY_COPY, REQUEST_PATHS, requestHref, type InquiryKind, type InquiryStatus, type RequestStatus } from "@/lib/inquiries";
import { LEAD_STATUS_LABELS, LEAD_STATUSES, suggestTier, TIER_LABELS, TIERS, type LeadPatch } from "@/lib/leads";
import { listAdminPeople } from "@/lib/admin/team";
import { stripUndefined } from "@/lib/validation/schemas";

/*
  THE INQUIRY REVIEW — one step: new → accepted | declined, each emailing
  the requester; reopen moves a decline back to new, quietly. Same
  discipline as applications (lib/admin/actions.ts): the move is checked
  against its allowed starting statuses in a transaction, so a double click
  or two staff can't send two emails, and the email runs after the commit.
*/

type Move = "accept" | "decline" | "reopen";
const MOVES: Record<Move, { from: RequestStatus[]; to: InquiryStatus; label: string }> = {
  accept: { from: ["new"], to: "accepted", label: "accepted" },
  decline: { from: ["new"], to: "declined", label: "declined" },
  reopen: { from: ["declined", "accepted"], to: "new", label: "reopened" },
};

export interface InquiryActionResult {
  ok: boolean;
  message: string;
}

function refresh(kind: InquiryKind, id: string) {
  revalidatePath(REQUEST_PATHS[kind]);
  revalidatePath(requestHref({ kind, id }));
  revalidatePath("/portal/admin");
}

export async function moveInquiry(id: string, move: Move, note?: string): Promise<InquiryActionResult> {
  const admin = await requireAdmin();
  const rule = MOVES[move];
  if (typeof id !== "string" || !id || !rule) return { ok: false, message: "That didn't come through. Refresh and try again." };
  const by = admin.name || admin.email;
  const cleanNote = typeof note === "string" && note.trim() ? note.trim().slice(0, 2000) : undefined;
  const ref = getAdminDb().collection(COLLECTIONS.inquiries).doc(id);

  let inquiry: InquiryDoc;
  try {
    inquiry = await getAdminDb().runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) throw new Error("Inquiry not found.");
      const d = snap.data() as InquiryDoc;
      // A lead has a pipeline, not a yes or no (saveLead below) — and no email to send.
      if (d.kind === "team") throw new Error("Team & Enterprise inquiries move through their own statuses.");
      if (!rule.from.includes(d.status)) throw new Error(`This is ${d.status} now — someone may have moved it. Refresh the page.`);
      tx.update(ref, {
        status: rule.to,
        decisions: FieldValue.arrayUnion({ outcome: rule.label, by, at: Timestamp.now(), ...(cleanNote ? { note: cleanNote } : {}) }),
      });
      return d;
    });
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Couldn't update it." };
  }

  await logActivity(admin, { area: REQUEST_AREAS[inquiry.kind], action: rule.label, label: `${inquiry.company} (${INQUIRY_COPY[inquiry.kind].noun})`, href: requestHref({ kind: inquiry.kind, id }) });

  let message = "Reopened. No email was sent.";
  if (move !== "reopen" && inquiry.kind !== "team") {
    const mail = (move === "accept" ? inquiryAcceptedEmail : inquiryDeclinedEmail)(inquiry.kind, inquiry);
    const sent = await sendSafely({ to: inquiry.email, mail: mail });
    message = `${move === "accept" ? "Accepted" : "Declined"}. ${sent ? `${inquiry.name} has been emailed.` : "The email didn't send — let them know directly."}`;
  }
  refresh(inquiry.kind, id);
  return { ok: true, message };
}

/**
 * AN ACCEPTED EVENT THAT NEEDS NO ROOM (it's on the open floor, or it fell
 * through): the Overview reminds staff about accepted events with no room
 * held, and this is how one stops being asked about.
 */
export async function setRoomNeeded(id: string, needed: boolean): Promise<InquiryActionResult> {
  const admin = await requireAdmin();
  if (typeof id !== "string" || !id || typeof needed !== "boolean") return { ok: false, message: "That didn't come through. Refresh and try again." };
  const ref = getAdminDb().collection(COLLECTIONS.inquiries).doc(id);
  const d = (await ref.get()).data() as InquiryDoc | undefined;
  if (!d || d.kind !== "event") return { ok: false, message: "Event request not found." };
  if (Boolean(d.roomNotNeeded) === !needed) return { ok: true, message: "No change." };
  await ref.update({ roomNotNeeded: !needed });
  await logActivity(admin, {
    area: REQUEST_AREAS.event,
    action: needed ? "said a room is needed for" : "said no room is needed for",
    label: `${d.company} (${INQUIRY_COPY.event.noun})`,
    href: requestHref({ kind: "event", id }),
  });
  refresh("event", id);
  return { ok: true, message: needed ? "It's back on the list of events that need a room." : "Got it. The Overview won't ask about a room for this one." };
}

export async function saveInquiryNotes(id: string, notes: string): Promise<InquiryActionResult> {
  const admin = await requireAdmin();
  if (typeof id !== "string" || !id) return { ok: false, message: "Missing inquiry." };
  const ref = getAdminDb().collection(COLLECTIONS.inquiries).doc(id);
  const before = (await ref.get()).data() as InquiryDoc | undefined;
  if (!before) return { ok: false, message: "Request not found." };
  const next = String(notes ?? "").slice(0, 4000);
  if ((before.notes ?? "") === next) return { ok: true, message: "No changes to save." };
  await ref.update({ notes: next });
  // That they changed, never what they say (see saveResearch in ./actions.ts).
  await logActivity(admin, {
    area: REQUEST_AREAS[before.kind],
    action: "updated the staff notes on",
    label: `${before.company} (${INQUIRY_COPY[before.kind].noun})`,
    href: requestHref({ kind: before.kind, id }),
  });
  revalidatePath(requestHref({ kind: before.kind, id }));
  return { ok: true, message: "Notes saved." };
}

const DAY = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const realDay = (d: string) => DAY.test(d) && new Date(`${d}T12:00:00Z`).toISOString().slice(0, 10) === d;

/**
 * WORK A LEAD (lib/leads.ts): any admin, only the fields that changed — two
 * people on one lead don't overwrite each other's. Nothing here emails the
 * company. What moved is in its history and the activity log; notes only as
 * THAT they changed.
 */
export async function saveLead(id: string, patch: LeadPatch): Promise<InquiryActionResult> {
  const admin = await requireAdmin();
  if (typeof id !== "string" || !id || !patch || typeof patch !== "object") return { ok: false, message: "That didn't come through. Refresh and try again." };
  const { status, tier, ownerEmail, estAnnualCents, nextStep, notes } = patch;
  if (status !== undefined && !LEAD_STATUSES.includes(status)) return { ok: false, message: "Pick a status." };
  if (tier !== undefined && tier !== null && !TIERS.includes(tier)) return { ok: false, message: "Pick a tier." };
  if (estAnnualCents !== undefined && estAnnualCents !== null && (!Number.isInteger(estAnnualCents) || estAnnualCents < 0 || estAnnualCents > 1_000_000_000)) return { ok: false, message: "Enter the annual value in dollars." };
  if (nextStep !== undefined && nextStep !== null && (typeof nextStep !== "string" || !realDay(nextStep))) return { ok: false, message: "That next-step date isn't a real day." };
  let owner: { email: string; name: string } | null | undefined;
  if (ownerEmail !== undefined) {
    const email = typeof ownerEmail === "string" ? ownerEmail.trim().toLowerCase() : "";
    const person = email ? (await listAdminPeople().catch(() => [])).find((p) => p.email === email && !p.removed) : undefined;
    if (email && !person) return { ok: false, message: "That person doesn't have admin access." };
    owner = person ? { email, name: person.name || email } : null;
  }

  const by = admin.name || admin.email;
  const ref = getAdminDb().collection(COLLECTIONS.inquiries).doc(id);
  let company = "";
  let outcomes: string[] = [];
  let notesChanged = false;
  try {
    await getAdminDb().runTransaction(async (tx) => {
      const d = (await tx.get(ref)).data() as InquiryDoc | undefined;
      if (!d || d.kind !== "team") throw new Error("Inquiry not found.");
      company = d.company;
      outcomes = [];
      if (status !== undefined && status !== d.status) outcomes.push(`moved it to ${LEAD_STATUS_LABELS[status]}`);
      if (owner !== undefined && (owner?.email ?? null) !== (d.owner?.email ?? null)) outcomes.push(owner ? `gave it to ${owner.name}` : "took the owner off");
      const now = (t: InquiryDoc["tier"]) => t ?? suggestTier(d).tier;
      if (tier !== undefined && now(tier) !== now(d.tier)) outcomes.push(`set the tier to ${TIER_LABELS[now(tier)]}`);
      const next = notes === undefined ? undefined : String(notes).slice(0, 4000);
      notesChanged = next !== undefined && next !== (d.notes ?? "");
      tx.update(ref, {
        ...stripUndefined({ status, tier, owner, estAnnualCents, nextStep, notes: next }),
        ...(outcomes.length ? { decisions: FieldValue.arrayUnion(...outcomes.map((outcome) => ({ outcome, by, at: Timestamp.now() }))) } : {}),
      });
    });
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Couldn't save it." };
  }

  const label = `${company} (${INQUIRY_COPY.team.noun})`;
  const href = requestHref({ kind: "team", id });
  if (outcomes.length) await logActivity(admin, { area: REQUEST_AREAS.team, action: `${outcomes.join(", ")} —`, label, href });
  if (notesChanged) await logActivity(admin, { area: REQUEST_AREAS.team, action: "updated the staff notes on", label, href });
  refresh("team", id);
  return { ok: true, message: "Saved." };
}
