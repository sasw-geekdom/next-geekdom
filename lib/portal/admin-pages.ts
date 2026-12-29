/*
  THE ADMIN'S OWN PAGES, for Search (December 2026). The sidebar folds Site
  content and Settings away, so typing "wi-fi" or "terms" has to get you
  there. Built from the sidebar itself (lib/portal/nav.ts) — a page added
  there is searchable, and one a role can't open isn't offered — plus the
  pages that have no link of their own. KEYWORDS are the words staff would
  type that aren't in the name.
*/
import { ADMIN_NAV } from "@/lib/portal/nav";
import { can, type Permission, type Role } from "@/lib/auth/roles";

const KEYWORDS: Record<string, string> = {
  "/portal/admin": "home dashboard needs attention revenue numbers",
  "/portal/admin/applications": "review research approve decline apply team review payment link",
  "/portal/admin/team-enterprise": "companies leads inquiries pipeline requests memberships",
  "/portal/admin/event-requests": "host an event venue offsite workshop room inquiries",
  "/portal/admin/studio-partners": "corporate partner studio inquiries requests",
  "/portal/admin/members": "people roster billing status plan add a member export",
  "/portal/admin/rooms": "book conference room schedule block hold weston longo weinkrantz miggie smalls",
  "/portal/admin/resources": "wi-fi wifi password slack hours faq links",
  "/portal/admin/copy": "website words text homepage club studio about contact headline edit",
  "/portal/admin/terms": "terms of membership agreement legal publish",
  "/portal/admin/events": "calendar this month in the club homepage add an event",
  "/portal/admin/field-notes": "blog posts articles stories publish",
  "/portal/admin/portfolio": "companies logos built at geekdom",
  "/portal/admin/gallery": "photos photo wall since 2011 pictures sync",
  "/portal/admin/team": "staff management roles permissions who can sign in access",
  "/portal/admin/tags": "complimentary free membership devsa discount perk label",
  "/portal/admin/emails": "automatic email wording templates test send unsubscribe",
  "/portal/admin/activity": "history audit who changed what",
};

const MORE: { href: string; label: string; group: string; keywords: string; permission?: Permission }[] = [
  { href: "/portal/admin/members/teams", label: "Teams", group: "Members", keywords: "team enterprise accounts seats" },
  { href: "/portal/admin/members/invitations", label: "Invitations", group: "Members", keywords: "invite members portal send launch", permission: "members.money" },
  { href: "/portal/admin/emails/members/new", label: "Write to members", group: "Settings", keywords: "new email announcement newsletter compose" },
  // Temporary (lib/admin/launch-tasks.ts): delete these two with the launch pages.
  { href: "/portal/admin/launch", label: "Launch tasks", group: "", keywords: "temporary checklist invite set up coworks" },
  { href: "/portal/admin/coworks", label: "Move from Coworks", group: "Launch tasks", keywords: "billing move all undo discount coworking" },
];

export interface AdminPage {
  href: string;
  label: string;
  /** The sidebar group it's under, so people learn where it lives. */
  group: string;
  keywords: string;
}

export function adminPages(role: Role): AdminPage[] {
  const nav = ADMIN_NAV.flatMap((g) => g.items.filter((i) => !i.permission || can(role, i.permission)).map((i) => ({ href: i.href, label: i.label, group: g.label ?? "", keywords: KEYWORDS[i.href] ?? "" })));
  const more = MORE.filter((p) => !p.permission || can(role, p.permission)).map(({ href, label, group, keywords }) => ({ href, label, group, keywords }));
  return [...nav, ...more].filter((p) => p.href !== "/portal/admin/search");
}
