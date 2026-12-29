// The portal's navigation model — shared by the sidebar and the mobile drawer.

import {
  BookOpen,
  Building2,
  CalendarDays,
  CalendarPlus,
  Contact,
  History,
  DoorOpen,
  Images,
  Inbox,
  LayoutGrid,
  Handshake,
  NotebookPen,
  Shapes,
  ShieldCheck,
  Tag,
  Type,
  UserRound,
  Users,
  Search,
  Mail,
  type LucideIcon,
  Scale,
} from "lucide-react";
import { can, type Permission, type Role } from "@/lib/auth/roles";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** A shorter label for the phone tab bar, where four sit side by side. */
  short?: string;
  /** Shown only to roles that have it (lib/auth/roles.ts). The page and its actions check too. */
  permission?: Permission;
}

export interface NavGroup {
  /** Omitted for a single ungrouped list. */
  label?: string;
  /**
   * Folded to one line until clicked, and open while you're on one of its
   * pages (Jesse, December 2026: 18 links of equal weight "seems really
   * busy"). For what isn't daily work — Search finds these pages too.
   */
  fold?: boolean;
  items: NavItem[];
}

/*
  WHAT A MEMBER SEES. The directory and FAQ render sample content for design
  review (data/mock/portal.ts) until their real versions are built.
*/
export const MEMBER_NAV: NavGroup[] = [
  {
    items: [
      { href: "/portal", label: "Dashboard", short: "Home", icon: LayoutGrid },
      { href: "/portal/directory", label: "Directory", icon: Contact },
      // Phase 4: the conference rooms (lib/rooms/).
      { href: "/portal/rooms", label: "Book a room", short: "Rooms", icon: DoorOpen },
      { href: "/portal/resources", label: "FAQ & resources", short: "FAQ", icon: BookOpen },
      { href: "/portal/profile", label: "Profile", icon: UserRound },
    ],
  },
];

/*
  WHAT THE ADMIN SWITCH OPENS. Staff only — rendered when the session's role is
  an admin role, and every page under /portal/admin re-checks that on
  the server. Hiding the Admin switch is UX; it is not the gate.
*/
/*
  GROUPED BY THE KIND OF WORK:
    Reviews       — what the APPLY button brings in: people (Club
                    applications) and companies (Team & Enterprise)
    Requests      — what the Club and Studio pages bring in: events to
                    host, and companies that want to work with the Studio
    Members       — the people (the roster, what members read)
    Site content  — what the public site shows
    Settings      — the admin itself: who can sign in (Admin access) and
                    what they did (Activity log). Admin access sat under
                    Members, but it's about Geekdom's team, not the Club.
  Invitations is NOT here: it's the launch tool for members who joined
  before the workflow existed, so it's a button on the Members page (and
  lives under /members, which keeps Members highlighted while it's open).
*/
/*
  THE TEMPORARY WORK, above everything while it lasts (lib/admin/launch-tasks.ts).
  The shell adds this link with its count, and leaves it out once every task
  is done. Move from Coworks is one of the tasks, so its page lights this up.
*/
export const LAUNCH_HREF = "/portal/admin/launch";
export const LAUNCH_PAGES = [LAUNCH_HREF, "/portal/admin/coworks"];

export const ADMIN_NAV: NavGroup[] = [
  {
    items: [
      { href: "/portal/admin", label: "Overview", icon: LayoutGrid },
      // One box for a person across members, applications and requests. "/" opens it too.
      { href: "/portal/admin/search", label: "Search", icon: Search },
    ],
  },
  {
    label: "Reviews",
    items: [
      { href: "/portal/admin/applications", label: "Club applications", icon: Inbox },
      { href: "/portal/admin/team-enterprise", label: "Team & Enterprise", icon: Building2 },
    ],
  },
  {
    label: "Requests",
    items: [
      { href: "/portal/admin/event-requests", label: "Event requests", icon: CalendarPlus },
      { href: "/portal/admin/studio-partners", label: "Studio partners", icon: Handshake },
    ],
  },
  {
    label: "Members",
    items: [
      { href: "/portal/admin/members", label: "Members", icon: Users },
      // Conference-room bookings and the rooms themselves.
      { href: "/portal/admin/rooms", label: "Rooms", icon: DoorOpen },
      // What members read on FAQ & resources, and the dashboard's Slack tile.
      { href: "/portal/admin/resources", label: "Member resources", icon: BookOpen },
    ],
  },
  {
    label: "Site content",
    fold: true,
    items: [
      // BY HOW OFTEN THEY'RE USED: events expire and need weekly attention,
      // Field Notes are regular work; the wall and the photo archive are
      // mostly set once.
      // The words on the public pages — the scope of work's "maintain
      // website content without developer assistance".
      { href: "/portal/admin/copy", label: "Site copy", icon: Type, permission: "site.claims" },
      // The Terms of Membership — what members agree to before the portal opens; published from here.
      { href: "/portal/admin/terms", label: "Terms", icon: Scale, permission: "site.claims" },
      { href: "/portal/admin/events", label: "Events", icon: CalendarDays },
      { href: "/portal/admin/field-notes", label: "Field Notes", icon: NotebookPen },
      { href: "/portal/admin/portfolio", label: "Portfolio", icon: Shapes, permission: "site.claims" },
      { href: "/portal/admin/gallery", label: "Photo archive", icon: Images, permission: "site.claims" },
    ],
  },
  {
    // About the admin itself, not the Club — last, like Linear's and
    // Vercel's settings: who can sign in, and the record of what they did.
    label: "Settings",
    fold: true,
    items: [
      // Who can sign in to this admin, and their role — Management manages
      // it; Staff can read it (so they know who to ask).
      { href: "/portal/admin/team", label: "Admin access", icon: ShieldCheck },
      // Member tags, and the PERK tags that make a membership complimentary.
      { href: "/portal/admin/tags", label: "Tags & perks", icon: Tag },
      // Every automated email, as people receive it — view only, with a test send.
      { href: "/portal/admin/emails", label: "Emails", icon: Mail },
      { href: "/portal/admin/activity", label: "Activity log", icon: History },
    ],
  },
];

/** The admin sidebar for one role: items it can't use are left out, and so is an emptied group. */
export function adminNavFor(role: Role): NavGroup[] {
  return ADMIN_NAV.map((g) => ({ ...g, items: g.items.filter((i) => !i.permission || can(role, i.permission)) })).filter((g) => g.items.length);
}

export const ADMIN_ROOT = "/portal/admin";

export function inAdmin(pathname: string): boolean {
  return pathname === ADMIN_ROOT || pathname.startsWith(ADMIN_ROOT + "/");
}

/**
 * Longest-prefix match, so /portal/admin/applications/abc123 highlights
 * Applications rather than Overview. A plain `startsWith` would match
 * "/portal" for every route and light up the whole sidebar.
 */
export function activeHref(pathname: string, groups: NavGroup[]): string | null {
  const match = groups
    .flatMap((g) => g.items)
    .filter((n) => pathname === n.href || pathname.startsWith(n.href + "/"))
    .sort((a, b) => b.href.length - a.href.length)[0];
  return match?.href ?? null;
}
