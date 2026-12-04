"use server";

import { revalidatePath } from "next/cache";
import { Timestamp } from "firebase-admin/firestore";
import { requireMember } from "@/lib/auth/session";
import { getMemberByEmail } from "@/lib/admin/queries";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { unsubscribeValid } from "@/lib/email/broadcasts";

/*
  CLUB ANNOUNCEMENTS ON OR OFF — the emails staff write from Settings →
  Emails. From Profile (the member, from the session) or from the
  unsubscribe link in one of those emails (signed per member, so a link
  can only ever unsubscribe the person it was sent to).
*/

export async function setMyAnnouncements(on: boolean): Promise<{ ok: boolean; message: string }> {
  const user = await requireMember();
  const m = await getMemberByEmail(user.email);
  if (!m) return { ok: false, message: "Only members have this setting." };
  await getAdminDb().collection(COLLECTIONS.members).doc(m.id).set({ emailPrefs: { announcements: Boolean(on), changedAt: Timestamp.now() } }, { merge: true });
  revalidatePath("/portal/profile");
  return { ok: true, message: on ? "You'll get Club announcements." : "No more Club announcements. Billing and sign-in emails still come." };
}

/** The unsubscribe page's button. */
export async function unsubscribeWithLink(memberId: string, token: string): Promise<{ ok: boolean }> {
  if (typeof memberId !== "string" || typeof token !== "string" || !unsubscribeValid(memberId, token)) return { ok: false };
  const ref = getAdminDb().collection(COLLECTIONS.members).doc(memberId);
  if (!(await ref.get()).exists) return { ok: false };
  await ref.set({ emailPrefs: { announcements: false, changedAt: Timestamp.now() } }, { merge: true });
  return { ok: true };
}
