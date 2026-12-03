import { requirePermission } from "@/lib/auth/session";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { listMembers } from "@/lib/admin/queries";
import { cleanDoc } from "@/lib/field-notes/schemas";
import { BASE_TERMS_VERSION, termsCurrent } from "@/lib/terms";
import { TERMS_DRAFT_DOC, listTermsVersions } from "@/lib/terms-server";
import { BUILTIN_TERMS_HTML } from "@/lib/terms-builtin";
import { PageHeader, AdminSection } from "@/components/admin/page-header";
import { TermsManager } from "@/components/admin/terms-manager";

export const metadata = { title: "Terms of Membership" };

/*
  SETTINGS → TERMS (Jesse, December 2026: "let the admin team update this").
  Management edits the Terms of Membership here and publishes them: a NEW
  VERSION asks every member to agree again; a SMALL FIX doesn't. /terms and
  the member portal's gate read what's published (lib/terms-server.ts).
*/
export default async function TermsAdminPage() {
  await requirePermission("site.claims");
  const [history, draftSnap, members] = await Promise.all([
    listTermsVersions(),
    getAdminDb().collection(COLLECTIONS.settings).doc(TERMS_DRAFT_DOC).get(),
    listMembers(),
  ]);
  const published = history[0] ?? null;
  const version = published?.version ?? BASE_TERMS_VERSION;
  const current = members.filter((m) => ["active", "trialing", "past_due"].includes(m.status));
  const d = draftSnap.exists ? draftSnap.data() : null;
  const draft = d
    ? {
        doc: cleanDoc(JSON.parse(String(d.json ?? "{}"))),
        updatedAt: d.updatedAt?.toDate?.().toISOString() ?? null,
        updatedBy: d.updatedBy?.name || d.updatedBy?.email || "",
      }
    : null;

  return (
    <>
      <PageHeader title="Terms of Membership" description="What members agree to before the member portal opens. Live at /terms." />
      <AdminSection>
        <TermsManager
          version={version}
          published={published ? { publishedAt: published.publishedAt, publishedBy: published.publishedBy, doc: published.doc } : null}
          agreed={current.filter((m) => termsCurrent(m.terms, version)).length}
          members={current.length}
          signedIn={current.filter((m) => m.terms).length}
          draft={draft}
          history={history.map((h) => ({ id: h.id, version: h.version, kind: h.kind, note: h.note, publishedAt: h.publishedAt, publishedBy: h.publishedBy, doc: h.doc }))}
          builtinHtml={BUILTIN_TERMS_HTML}
        />
      </AdminSection>
    </>
  );
}
