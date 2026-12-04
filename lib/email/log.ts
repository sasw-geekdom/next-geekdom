import "server-only";

import { Timestamp } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS, type EmailLogDoc } from "@/lib/firebase/collections";

/*
  EVERY EMAIL THE SITE SENDS, RECORDED (December 2026 — staff couldn't
  answer "did Dana get her sign-in link?"). One doc per address: which
  email, the subject, when, Resend's id, and the delivery status Resend
  reports back (app/api/resend/webhook). Never the body. Shown in a
  member's History in the admin.

  Never throws: a lost log line must not fail the send that caused it.
*/

export async function logEmail(entries: Omit<EmailLogDoc, "at" | "status">[]): Promise<void> {
  if (!entries.length) return;
  try {
    const db = getAdminDb();
    const batch = db.batch();
    const at = Timestamp.now();
    for (const e of entries) batch.set(db.collection(COLLECTIONS.emailLog).doc(), { ...e, to: e.to.toLowerCase(), at, status: "sent" } satisfies EmailLogDoc);
    await batch.commit();
  } catch (err) {
    console.error("[email] couldn't log", entries[0]?.subject, err);
  }
}

/** Every email sent to one address, newest first. One equality filter — no composite index. */
export async function emailsTo(address: string, limit = 50): Promise<(EmailLogDoc & { id: string })[]> {
  const snap = await getAdminDb().collection(COLLECTIONS.emailLog).where("to", "==", address.trim().toLowerCase()).get();
  return snap.docs
    .map((d) => ({ id: d.id, ...(d.data() as EmailLogDoc) }))
    .sort((a, b) => b.at.toMillis() - a.at.toMillis())
    .slice(0, limit);
}
