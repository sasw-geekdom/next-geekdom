import { getInquiry } from "@/lib/admin/inquiries";
import { after } from "next/server";
import { refreshIfStale } from "@/lib/stripe/refresh";
import Link from "next/link";
import { stripeViewOnly } from "@/lib/stripe/server";
import { getClubMoney } from "@/lib/stripe/money";
import { currentTermsVersion } from "@/lib/terms-server";
import { Download, Send } from "lucide-react";
import { listMembers } from "@/lib/admin/queries";
import { loginStates } from "@/lib/admin/member-logins";
import { readPerkTags } from "@/lib/perks-server";
import { MembersManager, type MemberRow } from "@/components/admin/members-manager";
import { PageHeader, AdminSection } from "@/components/admin/page-header";
import { buttonClass } from "@/components/ui/button";
import { requireAdmin } from "@/lib/auth/session";
import { can } from "@/lib/auth/roles";
import { MembersTabs } from "@/components/admin/members-tabs";
import { listTeams } from "@/lib/teams";

export const metadata = { title: "Members" };
// Room for the background billing refresh (lib/stripe/refresh.ts), which runs after the page is sent.
export const maxDuration = 120;

/**
 * The member roster: search, filters, "Add a member", and a slide-out per
 * member (components/admin/members-manager.tsx). Billing edits — refunds,
 * comps, plan changes — stay in Stripe, linked from each Stripe-billed record.
 */
export default async function MembersPage(props: PageProps<"/portal/admin/members">) {
  // On a view-only copy, keep members' billing copies current (at most daily, in the background).
  after(refreshIfStale);
  const { add, view, m, request } = await props.searchParams;
  const me = await requireAdmin();
  const money = can(me.role, "members.money");
  const exports = can(me.role, "data.export");
  const [members, logins, perks, teams] = await Promise.all([
    listMembers(),
    // Firebase being slow or down shouldn't take the roster with it.
    loginStates().catch(() => new Map()),
    readPerkTags().catch(() => []),
    listTeams().catch(() => []),
  ]);
  // Who still pays Coworks — only the "On a Coworks plan" view needs it. NOT
  // AWAITED: it's Stripe (lib/stripe/money.ts), and slow when it isn't cached.
  const coworks = getClubMoney().then(
    (x) => x?.coworksCustomerIds ?? null,
    () => null,
  );
  // "Add them as a member" on a won Team & Enterprise lead (lib/leads.ts) fills the form in.
  const won = add === "1" && money && typeof request === "string" ? await getInquiry(request).catch(() => null) : null;
  const startWith = won?.lead && won.status === "won" ? { name: won.name, email: won.email, company: won.company, plan: won.lead.tier } : undefined;
  const rows: MemberRow[] = members.map((m) => ({
    ...m,
    login: logins.get(m.email) ?? { state: "none" },
  }));
  const active = members.filter(
    (m) => m.status === "active" || m.status === "trialing" || m.status === "past_due",
  ).length;

  return (
    <>
      <PageHeader
        title="Members"
        description={`${active} current · ${members.length - active} former`}
        actions={
          <div className="flex flex-wrap gap-2">
            {/*
              THE LAUNCH INVITATIONS live here, not in the sidebar: they're for
              the members who joined before the workflow existed
              (lib/invitations.ts).
            */}
            {money && (
              <Link href="/portal/admin/members/invitations" className={buttonClass("outline", "sm", "border-border bg-bone-light")}>
                <Send className="h-3.5 w-3.5" strokeWidth={1.8} />
                Invitations
              </Link>
            )}
            {/*
              A plain <a>, not <Link>: a file download from a route handler.
              Client-side navigation would fetch the CSV as an RSC payload.
            */}
            {exports && (
              // eslint-disable-next-line @next/next/no-html-link-for-pages
              <a href="/api/admin/export/members" className={buttonClass("outline", "sm", "border-border bg-bone-light")}>
                <Download className="h-3.5 w-3.5" strokeWidth={1.8} />
                Export CSV
              </a>
            )}
          </div>
        }
      />
      <AdminSection>
        <MembersTabs active="people" people={active} teams={teams.length} />
        <div className="mt-6" />
        <MembersManager teams={teams.map((t) => ({ id: t.id, name: t.name, plan: t.plan, ownerId: t.ownerId, seats: t.seats, used: t.used }))} members={rows} perks={perks} canManageMoney={money} billingViewOnly={stripeViewOnly()} coworksCustomers={coworks} termsVersion={await currentTermsVersion()} startAdding={add === "1"} startWith={startWith} startView={typeof view === "string" ? view : undefined} startMemberId={typeof m === "string" ? m : undefined} />
      </AdminSection>
    </>
  );
}
