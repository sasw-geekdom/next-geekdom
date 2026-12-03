import { redirect } from "next/navigation";
import { requireMember } from "@/lib/auth/session";
import { getMemberByEmail } from "@/lib/admin/queries";
import { termsCurrent, TERMS_PATH } from "@/lib/terms";
import { currentTermsVersion, getPublishedTerms, listTermsVersions } from "@/lib/terms-server";
import { PortalPage } from "@/components/portal/portal-page";
import { TermsText } from "@/components/site/terms-text";
import { TermsAgree } from "@/components/portal/terms-agree";
import { CONTACT_EMAIL } from "@/lib/site";

export const metadata = { title: "Terms of Membership" };

/*
  "OUR TERMS HAVE CHANGED" (December 2026). Where lib/portal/gate.ts sends a
  member who had finished the welcome when Management published a NEW
  version of the Terms of Membership in the admin: what changed (the note
  Management wrote), the terms themselves, and "I agree" — one page, not the
  whole welcome flow again. Agreeing records it and opens the portal.
*/
export default async function PortalTermsPage() {
  const user = await requireMember();
  const member = await getMemberByEmail(user.email);
  if (!member) redirect("/portal");
  const version = await currentTermsVersion();
  if (termsCurrent(member.terms, version)) redirect("/portal");
  if (!member.onboarding.welcomedAt) redirect("/portal/welcome");

  const published = await getPublishedTerms();
  // The note on the newest NEW version — a fix since then doesn't replace "what changed".
  const changed = (await listTermsVersions().catch(() => [])).find((v) => v.kind === "new" && v.version === version);
  const effective = published ? new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", month: "long", day: "numeric", year: "numeric" }).format(new Date(published.publishedAt)) : null;

  return (
    <PortalPage compact eyebrow="Terms of Membership" title={member.terms ? "Our Terms of Membership have changed." : "One step before the portal."}>
      <div className="flex max-w-2xl flex-col gap-6">
        <p className="leading-relaxed text-graphite">
          {member.terms
            ? `We've updated the terms you agreed to${effective ? ` — the new version is dated ${effective}` : ""}. Read them, and agree to keep using the member portal.`
            : "Read the Terms of Membership, and agree to open the member portal."}
        </p>
        {changed?.note && (
          <div className="border-l-2 border-clay bg-bone-light px-4 py-3">
            <p className="text-[13px] text-muted-foreground">What changed</p>
            <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-graphite">{changed.note}</p>
          </div>
        )}
        {published ? (
          <div data-lenis-prevent className="flex max-h-[28rem] flex-col gap-10 overflow-y-auto border border-border bg-bone-light p-6">
            <TermsText doc={published.doc} />
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            The full text is at{" "}
            <a href={TERMS_PATH} target="_blank" rel="noopener" className="text-graphite underline decoration-clay decoration-1 underline-offset-2">
              geekdom.com/terms
            </a>
            .
          </p>
        )}
        <TermsAgree />
        <p className="text-[13px] text-muted-foreground">
          Questions about the terms?{" "}
          <a href={`mailto:${CONTACT_EMAIL}`} className="text-graphite underline decoration-clay decoration-1 underline-offset-2">
            {CONTACT_EMAIL}
          </a>
        </p>
      </div>
    </PortalPage>
  );
}
