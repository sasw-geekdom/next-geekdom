import { NextResponse, type NextRequest } from "next/server";
import { Timestamp } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { unsubscribeValid } from "@/lib/email/broadcasts";

/*
  ONE-CLICK UNSUBSCRIBE (RFC 8058) — what Gmail's and Apple Mail's
  "Unsubscribe" button posts to, from the List-Unsubscribe header on every
  member email staff send. Signed per member; anything else is a 400.
  The visible link in the email goes to the /unsubscribe page instead,
  which asks first (link scanners open links; they don't press buttons).
*/
export async function POST(request: NextRequest) {
  const m = request.nextUrl.searchParams.get("m") ?? "";
  const t = request.nextUrl.searchParams.get("t") ?? "";
  if (!m || !t || !unsubscribeValid(m, t)) return NextResponse.json({ ok: false }, { status: 400 });
  const ref = getAdminDb().collection(COLLECTIONS.members).doc(m);
  if ((await ref.get()).exists) await ref.set({ emailPrefs: { announcements: false, changedAt: Timestamp.now() } }, { merge: true });
  return NextResponse.json({ ok: true });
}
