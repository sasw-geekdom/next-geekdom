"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { Timestamp } from "firebase-admin/firestore";
import { requireMember } from "@/lib/auth/session";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { getMemberByEmail } from "@/lib/admin/queries";
import { termsCurrent } from "@/lib/terms";
import { currentTermsVersion } from "@/lib/terms-server";
import { WELCOME_SEEN_COOKIE } from "@/lib/onboarding";

/**
 * Record that the signed-in member agrees to the CURRENT Terms of
 * Membership (lib/terms-server.ts). The member is resolved from the
 * SESSION, never from the request. Agreeing again to the same version
 * keeps the first date — it's when they agreed, not when they last saved.
 *
 * A member who had already finished the welcome (agreeing on /portal/terms
 * to a NEW version) gets the welcome cookie back, so proxy.ts lets them
 * into the portal again; a first-timer's cookie is set by finishing the
 * welcome, as before.
 */
export async function acceptTerms(): Promise<{ ok: boolean; message: string }> {
  const user = await requireMember();
  const me = await getMemberByEmail(user.email);
  if (!me) return { ok: false, message: "There's no membership on this account." };
  const version = await currentTermsVersion();
  if (!termsCurrent(me.terms, version)) {
    await getAdminDb()
      .collection(COLLECTIONS.members)
      .doc(me.id)
      .update({ terms: { version, acceptedAt: Timestamp.now() }, updatedAt: Timestamp.now() });
  }
  if (me.onboarding.welcomedAt) {
    (await cookies()).set(WELCOME_SEEN_COOKIE, "1", { httpOnly: true, sameSite: "lax", path: "/", secure: process.env.NODE_ENV === "production", maxAge: 30 * 86_400 });
  }
  revalidatePath("/portal", "layout");
  return { ok: true, message: "Thanks — you've agreed to the Terms of Membership." };
}
