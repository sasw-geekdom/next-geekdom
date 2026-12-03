"use server";

import { revalidatePath, updateTag } from "next/cache";
import { Timestamp } from "firebase-admin/firestore";
import { adminAllowed } from "@/lib/auth/session";
import { MANAGEMENT_ONLY_MESSAGE } from "@/lib/auth/roles";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { cleanDoc, docText } from "@/lib/field-notes/schemas";
import { logActivity } from "@/lib/admin/activity";
import { TERMS_DRAFT_DOC, TERMS_TAG, currentTermsVersion } from "@/lib/terms-server";

/*
  EDITING THE TERMS OF MEMBERSHIP (Settings → Terms; lib/terms-server.ts).
  MANAGEMENT ONLY (`site.claims` — the terms speak for Geekdom in public,
  like Site copy). The draft is private until published:

    · saveTermsDraft   the text being worked on, in settings/termsDraft
    · publishTerms     "new" — a NEW VERSION (dated today): every member is
                       asked to agree again at their next visit, and the
                       note (required) is what they're shown as "what
                       changed"; "fix" — the SAME version with a corrected
                       text: nobody is asked again. Either way the text
                       before it stays in the history.
    · discardTermsDraft

  Every publish is logged (Terms); drafts aren't, like Field Notes.
*/

type Done = { ok: boolean; message: string };
const MIN_TEXT = 200;
const MAX_JSON = 400_000;

export async function saveTermsDraft(doc: unknown): Promise<Done> {
  const admin = await adminAllowed("site.claims");
  if (!admin) return { ok: false, message: MANAGEMENT_ONLY_MESSAGE };
  const clean = cleanDoc(doc);
  const json = JSON.stringify(clean);
  if (json.length > MAX_JSON) return { ok: false, message: "That's too long to save." };
  await getAdminDb()
    .collection(COLLECTIONS.settings)
    .doc(TERMS_DRAFT_DOC)
    .set({ json, updatedAt: Timestamp.now(), updatedBy: { name: admin.name ?? "", email: admin.email } });
  revalidatePath("/portal/admin/terms");
  return { ok: true, message: "Draft saved. Nothing is public until you publish." };
}

export async function discardTermsDraft(): Promise<Done> {
  const admin = await adminAllowed("site.claims");
  if (!admin) return { ok: false, message: MANAGEMENT_ONLY_MESSAGE };
  await getAdminDb().collection(COLLECTIONS.settings).doc(TERMS_DRAFT_DOC).delete();
  revalidatePath("/portal/admin/terms");
  return { ok: true, message: "Draft discarded." };
}

/** Today in Central time, as the version of a new text: "2026-12-03" (then "2026-12-03-2" the same day). */
function todayVersion(): string {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  return p; // en-CA formats as YYYY-MM-DD
}

export async function publishTerms(kind: "new" | "fix", note: string): Promise<Done> {
  const admin = await adminAllowed("site.claims");
  if (!admin) return { ok: false, message: MANAGEMENT_ONLY_MESSAGE };
  if (kind !== "new" && kind !== "fix") return { ok: false, message: "Choose a new version or a small fix." };
  const why = String(note ?? "").trim().slice(0, 1000);
  if (kind === "new" && why.length < 10) return { ok: false, message: "Say what changed — members read it before they agree." };

  const db = getAdminDb();
  const draftSnap = await db.collection(COLLECTIONS.settings).doc(TERMS_DRAFT_DOC).get();
  if (!draftSnap.exists) return { ok: false, message: "Save the draft first." };
  const doc = cleanDoc(JSON.parse(String(draftSnap.data()?.json ?? "{}")));
  if (docText(doc).length < MIN_TEXT) return { ok: false, message: "That's too short to be the terms. Check the draft." };

  const current = await currentTermsVersion();
  let version = current;
  if (kind === "new") {
    const base = todayVersion();
    const taken = new Set((await db.collection(COLLECTIONS.termsVersions).where("version", ">=", base).get()).docs.map((d) => String(d.data().version)));
    version = base;
    for (let n = 2; taken.has(version) || version === current; n++) version = `${base}-${n}`;
  }

  await db.collection(COLLECTIONS.termsVersions).add({
    version,
    json: JSON.stringify(doc),
    kind,
    note: why,
    publishedAt: Timestamp.now(),
    publishedBy: { name: admin.name ?? "", email: admin.email },
  });
  await db.collection(COLLECTIONS.settings).doc(TERMS_DRAFT_DOC).delete().catch(() => undefined);
  updateTag(TERMS_TAG);
  revalidatePath("/terms");
  revalidatePath("/portal", "layout");
  await logActivity(admin, {
    area: "terms",
    action: kind === "new" ? `published a new version (${version}) of` : `published a fix to version ${version} of`,
    label: "the Terms of Membership",
    href: "/portal/admin/terms",
  });
  return {
    ok: true,
    message:
      kind === "new"
        ? `Published version ${version}. Members are asked to agree at their next visit.`
        : `Published the fix. Still version ${version} — nobody is asked again.`,
  };
}

