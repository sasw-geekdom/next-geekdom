import "server-only";

import { unstable_cache } from "next/cache";
import { dataKey, getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { cleanDoc } from "@/lib/field-notes/schemas";
import type { RichDoc } from "@/lib/field-notes/types";
import { BASE_TERMS_VERSION } from "@/lib/terms";
import type { Timestamp } from "firebase-admin/firestore";

/*
  THE TERMS, AS PUBLISHED FROM THE ADMIN (Settings → Terms of Membership;
  Jesse, December 2026 — "let the admin team update this").

  `termsVersions`: one doc per PUBLISH — the text (Field Notes' rich-text
  allowlist, stored as a JSON string), its version, who, when, and what kind:
    · "new" — a new version. Its version id is new, so every member's
      agreement is no longer current: they're asked again at their next
      visit (lib/portal/gate.ts → /portal/terms).
    · "fix" — the same version, a corrected text (a typo, a link). Nobody is
      asked again; the old text stays in the history.
  The newest doc is what /terms shows. `settings/termsDraft` holds the text
  being worked on, so a half-finished edit is never public.

  Before the first publish there are no docs: the current version is
  BASE_TERMS_VERSION and /terms shows the text written into its page.

  Read through a cache with an expiry (60s, tag "terms"), like site copy:
  publishing clears it on the copy it happened on, and the others catch up
  within a minute.
*/

export const TERMS_TAG = "terms";
export const TERMS_DRAFT_DOC = "termsDraft";

export interface TermsVersion {
  id: string;
  version: string;
  doc: RichDoc;
  kind: "new" | "fix";
  note: string;
  publishedAt: string; // ISO
  publishedBy: string;
}

interface TermsVersionDoc {
  version: string;
  json: string;
  kind: "new" | "fix";
  note: string;
  publishedAt: Timestamp;
  publishedBy: { name: string; email: string };
}

export const toTermsVersion = (id: string, d: TermsVersionDoc): TermsVersion => ({
  id,
  version: d.version,
  doc: cleanDoc(safeParse(d.json)),
  kind: d.kind,
  note: d.note ?? "",
  publishedAt: d.publishedAt.toDate().toISOString(),
  publishedBy: d.publishedBy?.name || d.publishedBy?.email || "Geekdom",
});

function safeParse(json: string): unknown {
  try {
    return JSON.parse(json);
  } catch {
    return null;
  }
}

/** Every published text, newest first — the admin's history. Uncached. */
export async function listTermsVersions(): Promise<TermsVersion[]> {
  const snap = await getAdminDb().collection(COLLECTIONS.termsVersions).orderBy("publishedAt", "desc").get();
  return snap.docs.map((d) => toTermsVersion(d.id, d.data() as TermsVersionDoc));
}

async function readLatest(): Promise<TermsVersion | null> {
  const snap = await getAdminDb().collection(COLLECTIONS.termsVersions).orderBy("publishedAt", "desc").limit(1).get();
  const d = snap.docs[0];
  return d ? toTermsVersion(d.id, d.data() as TermsVersionDoc) : null;
}

const cachedLatest = unstable_cache(readLatest, [dataKey("terms:v1")], { tags: [TERMS_TAG], revalidate: 60 });

/** The published terms, or null before the first publish (then /terms shows its built-in text). Never throws. */
export async function getPublishedTerms(): Promise<TermsVersion | null> {
  return cachedLatest().catch(() => null);
}

/** The version members must have agreed to. */
export async function currentTermsVersion(): Promise<string> {
  return (await getPublishedTerms())?.version ?? BASE_TERMS_VERSION;
}
