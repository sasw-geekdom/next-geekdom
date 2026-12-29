import { requireAdmin } from "@/lib/auth/session";
import { listTeams } from "@/lib/teams";
import { listEvents } from "@/lib/content/events";
import { listNotes } from "@/lib/field-notes/notes";
import { adminPages } from "@/lib/portal/admin-pages";
import { listApplications, listMembers } from "@/lib/admin/queries";
import { listInquiries } from "@/lib/admin/inquiries";
import { INQUIRY_COPY, requestHref, type InquiryKind } from "@/lib/inquiries";
import { normalizeApplicationStatus } from "@/lib/firebase/collections";
import { PageHeader, AdminSection } from "@/components/admin/page-header";
import { tableDate } from "@/components/admin/admin-ui";
import { AdminSearch, type SearchRow } from "@/components/admin/admin-search";

export const metadata = { title: "Search" };

/*
  SEARCH ACROSS THE ADMIN (Jesse, November 2026) — one box for a person,
  wherever they are: members, applications, every kind of request. Since
  December 2026 also teams, events, Field Notes and THE ADMIN'S OWN PAGES
  (lib/portal/admin-pages.ts), because the sidebar folds some of them away.
  The lists are read once here, slimmed to what's searched and shown,
  and filtered AS YOU TYPE in the browser (components/admin/admin-search.tsx)
  — a few hundred rows, like Members' own list. "/" anywhere in the admin
  opens it (portal-shell). The admin layout checks the role.
*/
export default async function AdminSearchPage(props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { q } = await props.searchParams;
  const me = await requireAdmin();
  const [members, applications, requests, teams, events, notes] = await Promise.all([
    listMembers().catch(() => []),
    listApplications({ limit: 2000 }).catch(() => []),
    listInquiries(1000).catch(() => []),
    listTeams().catch(() => []),
    listEvents().catch(() => []),
    listNotes().catch(() => []),
  ]);
  const digits = (p: string | null | undefined) => (p ?? "").replace(/\D/g, "");
  const pages: SearchRow[] = adminPages(me.role).map((p) => ({ id: p.href, name: p.label, email: "", extra: `${p.group} ${p.keywords}`, href: p.href, meta: p.group, status: null }));
  const t: SearchRow[] = teams.map((x) => ({
    id: x.id,
    name: x.name,
    email: x.ownerEmail,
    extra: [x.ownerName, ...x.people.map((p) => `${p.name} ${p.email}`)].join(" "),
    href: `/portal/admin/members?m=${x.ownerId}`,
    meta: `${x.plan === "team" ? "Team" : "Enterprise"} · ${x.used} ${x.used === 1 ? "person" : "people"}`,
    status: { kind: "member", value: x.status },
  }));
  const ev: SearchRow[] = events.map((x) => ({ id: x.id, name: x.title, email: "", extra: `${x.host ?? ""} event`, href: "/portal/admin/events", meta: x.dateLabel, status: null }));
  const fn: SearchRow[] = notes.map((x) => ({ id: x.id, name: x.title || "Untitled", email: "", extra: "field note", href: `/portal/admin/field-notes/${x.id}`, meta: x.status === "published" ? "Live" : "Draft", status: null }));

  const m: SearchRow[] = members.map((x) => ({
    id: x.id,
    name: x.name,
    email: x.email,
    extra: x.company ?? "",
    href: `/portal/admin/members?m=${x.id}`,
    meta: `Joined ${tableDate(x.joinedAt)}`,
    status: { kind: "member", value: x.status },
  }));
  const a: SearchRow[] = applications.map((x) => ({
    id: x.id,
    name: x.name,
    email: x.email,
    extra: [x.company, x.city].filter(Boolean).join(" "),
    phone: digits(x.phone),
    href: `/portal/admin/applications/${x.id}`,
    meta: `Applied ${tableDate(x.createdAt)}`,
    status: { kind: "application", value: normalizeApplicationStatus(x.status) },
  }));
  const r: (SearchRow & { kind: InquiryKind })[] = requests.map((x) => ({
    id: x.id,
    name: [x.company, x.name].filter(Boolean).join(" · "),
    email: x.email,
    extra: "",
    phone: digits(x.lead?.phone),
    kind: x.kind,
    href: requestHref(x),
    meta: `Received ${tableDate(x.createdAt)}`,
    status: { kind: "request", value: x.status },
  }));

  return (
    <>
      <PageHeader title="Search" description="Anyone or anything in the admin, by name, email, company or phone." />
      <AdminSection>
        <AdminSearch initial={typeof q === "string" ? q : ""} groups={[
            { title: "Pages", rows: pages },
            { title: "Members", rows: m },
            { title: "Teams", rows: t },
            { title: "Club applications", rows: a },
            ...(["team", "event", "partner"] as const).map((k) => ({ title: INQUIRY_COPY[k].label, rows: r.filter((x) => x.kind === k) })),
            { title: "Events", rows: ev },
            { title: "Field Notes", rows: fn },
          ]}
        />
      </AdminSection>
    </>
  );
}
