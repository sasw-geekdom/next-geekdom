import "server-only";
import { Timestamp, type DocumentReference } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";

/*
  CLAIM A STRIPE EVENT BEFORE HANDLING IT (December 2026, from the
  next-angels review). The webhook used to READ `stripeEvents/{id}` and
  write it only after success, so two deliveries of one event close
  together could both pass the read and both send the same email. Now the
  first delivery CREATES the record (which fails if it exists) before any
  work:

    claimed    — first delivery: handle it, then markHandled()
    duplicate  — already handled: acknowledge, skip
    in_flight  — another delivery is handling it right now: answer 409, and
                 Stripe tries again later rather than running it twice at once

  Kept from before, and better than next-angels' version: a FAILED handler
  releases the claim (releaseEvent), so Stripe's retry runs it again instead
  of the event being marked done and lost. A claim older than STALE_MS (a
  crashed or timed-out run) is taken over.

  Records written before this (`{ type, at }`, no status) read as handled.
*/

export type Claim = "claimed" | "duplicate" | "in_flight";

const STALE_MS = 10 * 60 * 1000;

export async function claimEvent(ref: DocumentReference, type: string): Promise<Claim> {
  try {
    await ref.create({ type, status: "processing", claimedAt: Timestamp.now() });
    return "claimed";
  } catch (error) {
    // 6 = ALREADY_EXISTS; anything else is a real failure for the caller.
    if ((error as { code?: number }).code !== 6) throw error;
  }
  return getAdminDb().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const data = snap.data() as { status?: string; claimedAt?: Timestamp } | undefined;
    if (!data) {
      // Released between our create and this read: take it.
      tx.set(ref, { type, status: "processing", claimedAt: Timestamp.now() });
      return "claimed";
    }
    if (data.status !== "processing") return "duplicate";
    if (data.claimedAt && Date.now() - data.claimedAt.toMillis() < STALE_MS) return "in_flight";
    tx.update(ref, { claimedAt: Timestamp.now() });
    return "claimed";
  });
}

/** Handled: later deliveries are skipped. */
export async function markHandled(ref: DocumentReference, type: string): Promise<void> {
  await ref.set({ type, status: "done", at: Timestamp.now() }).catch((e) => console.error("[stripe] couldn't mark the event handled", e));
}

/** Failed: let Stripe's retry claim it again. */
export async function releaseEvent(ref: DocumentReference): Promise<void> {
  await ref.delete().catch((e) => console.error("[stripe] couldn't release the event", e));
}
