import Link from "next/link";
import { PageHeader, AdminSection } from "@/components/admin/page-header";
import { ChevronRight } from "lucide-react";
import { ADMIN_CHIP, RowLink, Status, Table, Td, Th, Tr, tableDate } from "@/components/admin/admin-ui";
import { buttonClass } from "@/components/ui/button";
import { CATALOG, EMAIL_GROUPS } from "@/lib/email/catalog";
import { readEmailEdits } from "@/lib/email/edits";
import { listBroadcasts } from "@/lib/email/broadcasts";
import { describeAudience } from "@/lib/email/audience";
import { requireAdmin } from "@/lib/auth/session";
import { can } from "@/lib/auth/roles";
import { cn } from "@/lib/utils";

export const metadata = { title: "Emails" };

/*
  SETTINGS → EMAILS — the starting point (Jesse, December 2026: the
  two-pane browser, 45 emails beside a preview under two tabs, left a first
  visitor not knowing where to start).

  One page, two plain lists, one action:
    · TO MEMBERS — what the team writes (drafts first, then sent). "Write
      to members" is the page's one button.
    · SENT AUTOMATICALLY — what the site sends on its own, grouped by when
      it goes out, one line each. A row opens that email on its own page
      (./automatic/[key]) to see it, test it, or change its wording.
*/
export default async function AdminEmailsPage() {
  const me = await requireAdmin();
  const [edits, broadcasts] = await Promise.all([readEmailEdits().catch(() => ({}) as Record<string, Record<string, string>>), listBroadcasts().catch(() => [])]);
  const manage = can(me.role, "emails.manage");
  const drafts = broadcasts.filter((b) => b.status !== "sent");
  const sent = broadcasts.filter((b) => b.status === "sent").slice(0, 10);

  return (
    <>
      <PageHeader
        title="Emails"
        description="What the team writes to members, and what the site sends on its own."
        actions={
          <Link href="/portal/admin/emails/members/new" className={buttonClass("ink", "sm")}>
            Write to members
          </Link>
        }
      />
      <AdminSection>
        <section aria-labelledby="to-members">
          <h2 id="to-members" className="text-base font-medium text-graphite">
            To members
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            News and notes from the team — to everyone in the Club, a plan, a tag, or people you pick. {manage ? "You can send them." : "Anyone can write one; Management sends it."}
          </p>
          {broadcasts.length === 0 ? (
            <div className="mt-4 border border-dashed border-border px-5 py-6 text-sm text-muted-foreground">
              Nothing written yet.{" "}
              <Link href="/portal/admin/emails/members/new" className="text-graphite underline decoration-clay decoration-1 underline-offset-2">
                Write the first one
              </Link>
              .
            </div>
          ) : (
            <Table className="mt-4">
              <thead>
                <tr>
                  <Th>Subject</Th>
                  <Th className="w-48 max-md:hidden">To</Th>
                  <Th className="w-56">Status</Th>
                </tr>
              </thead>
              <tbody>
                {[...drafts, ...sent].map((b) => (
                  <Tr key={b.id}>
                    <Td>
                      <RowLink href={`/portal/admin/emails/members/${b.id}`}>
                        <span className="truncate font-medium text-graphite">{b.subject}</span>
                      </RowLink>
                    </Td>
                    <Td className="max-md:hidden">{describeAudience(b.audience)}</Td>
                    <Td>
                      {b.status === "sent" ? (
                        <Status kind="done">
                          Sent {tableDate(b.sentAt)} · {b.counts?.sent ?? 0}
                        </Status>
                      ) : b.status === "sending" ? (
                        <Status kind="progress">Sending</Status>
                      ) : (
                        <Status kind="todo">Draft · {b.createdBy}</Status>
                      )}
                    </Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          )}
        </section>

        <section aria-labelledby="automatic" className="mt-12">
          <h2 id="automatic" className="text-base font-medium text-graphite">
            Sent automatically
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            {manage
              ? "The site sends these on its own — when someone applies, pays or books a room. Open one to read it exactly as people get it, send yourself a test, or rewrite it in your own words."
              : "The site sends these on its own — when someone applies, pays or books a room. Open one to read it exactly as people get it, or send yourself a test. Management can rewrite them."}
          </p>
          {/*
            FOLDED BY MOMENT (Jesse, December 2026: 45 rows read as "a really
            long list"). Nine headings, closed; each says how many emails it
            holds and how many have edited wording, so a change is never
            hidden. Native <details>: keyboard and screen readers for free.
          */}
          <div className="mt-4 border border-border bg-bone-light">
            {EMAIL_GROUPS.map((g) => {
              const items = CATALOG.filter((e) => e.group === g);
              if (!items.length) return null;
              const editedCount = items.filter((e) => edits[e.key] && Object.keys(edits[e.key]).length).length;
              return (
                <details key={g} className="group border-b border-border last:border-b-0">
                  <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 hover:bg-bone focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-clay [&::-webkit-details-marker]:hidden">
                    <ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-90" strokeWidth={1.8} />
                    <span className="text-sm font-medium text-graphite">{g}</span>
                    <span className="text-[13px] text-muted-foreground">
                      {items.length} {items.length === 1 ? "email" : "emails"}
                      {editedCount > 0 && ` · ${editedCount} edited`}
                    </span>
                  </summary>
                  <ul className="border-t border-border">
                    {items.map((e) => {
                      const edited = Boolean(edits[e.key] && Object.keys(edits[e.key]).length);
                      return (
                        <li key={e.key} className="border-b border-border last:border-b-0">
                          <Link
                            href={`/portal/admin/emails/automatic/${e.key}`}
                            className="grid gap-x-6 gap-y-0.5 py-2.5 pl-11 pr-4 text-sm hover:bg-bone focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-clay md:grid-cols-[minmax(0,1fr)_12rem] lg:grid-cols-[minmax(0,23rem)_11rem_minmax(0,1fr)]"
                          >
                            <span className="flex min-w-0 items-baseline gap-2">
                              <span className="truncate text-graphite">{e.title}</span>
                              {edited && <span className={cn(ADMIN_CHIP, "shrink-0")}>Edited</span>}
                            </span>
                            <span className="truncate text-muted-foreground max-md:hidden">To {e.to.charAt(0).toLowerCase() + e.to.slice(1)}</span>
                            <span className="truncate text-muted-foreground max-lg:hidden">{e.when}</span>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </details>
              );
            })}
          </div>
        </section>
      </AdminSection>
    </>
  );
}
