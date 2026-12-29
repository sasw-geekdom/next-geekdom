"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, ArrowUpRight, ChevronDown, ChevronLeft, ChevronRight, ExternalLink, Plus, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/field";
import { Combobox } from "@/components/ui/combobox";
import { Switch } from "@/components/ui/switch";
import { Drawer } from "@/components/ui/drawer";
import { ADMIN_CHIP, ADMIN_LABEL, MemberStatusLabel, RowButton, Table, Td, Th, Tr, tableDate, type SortDir } from "@/components/admin/admin-ui";
import { cn } from "@/lib/utils";
import { useSettled } from "@/lib/use-settled";
import { ARROW, LINK_ARROW } from "@/components/site/section";
import { centralParts } from "@/lib/content/dates";
import { addTeammateForOwner, createMemberLogin, removeTeammateForOwner, saveMember } from "@/lib/admin/member-actions";
import { hasTeam, PLANS, planOf, type PlanId } from "@/lib/membership";
import { TeamCard } from "@/components/portal/team-card";
import type { Member } from "@/lib/admin/types";
import { compActive, compDate, compLine, compRunning, compUntil, isPerk, perkSummary, type PerkTag } from "@/lib/perks";
import { cancelClubBilling, keepClubBilling, linkStripe, memberBilling, moveToClubBilling, previewMoveToClub, startClubBilling, undoMoveToClub, stripeSnapshot, stripeSuggestion, type MovePlan, type StripeSnapshot, type StripeSuggestion } from "@/lib/admin/stripe-actions";
import { sendPortalInvite, sendTermsReminder } from "@/lib/admin/member-email-actions";
import { memberDetails, type HistoryEvent } from "@/lib/admin/member-history-actions";
import type { BillingView } from "@/lib/stripe/billing";
import { ExitSurvey, type ExitAnswer } from "@/components/portal/exit-survey";
import { InvoiceComposer, MailboxControl } from "@/components/admin/billing-extras";
import { exitReasonLabel } from "@/lib/membership-exit";
import { termsCurrent } from "@/lib/terms";
import type { MemberStatus } from "@/lib/firebase/collections";

/*
  THE MEMBER ROSTER, and the drawer that adds and edits a member.

  Borrowed from next-angels' membership CRM, adapted to one person per
  membership:
    · a toolbar — search by name or email, filters for status, sign-in and
      tag (the tag filter appears only once a tag is in use);
    · a slide-out per member whose sections fold with a one-line summary;
    · staff-only tags and notes beside the membership;
    · the portal login's state per person — no login, never signed in, or
      last signed in — so "has this person got in?" needs no trip to Firebase.

  The list is searched in the browser: ~400 rows is one Firestore read and
  instant filtering, not a server round trip per keystroke.
*/

export type LoginState =
  | { state: "none" }
  | { state: "invited" }
  | { state: "active"; lastSignIn: string };

export type MemberRow = Member & { login: LoginState };

const STATUS_LABEL: Record<MemberStatus, string> = {
  active: "Active",
  trialing: "Active", // billing set to start later; the Billing box says when
  past_due: "Past due",
  canceled: "Canceled",
  inactive: "Paused",
};

/** What staff can set by hand. Past due and trialing come only from Stripe. */
const EDITABLE_STATUSES = [
  { value: "active", label: "Active" },
  { value: "inactive", label: "Paused — stepping away, expected back" },
  { value: "canceled", label: "Canceled — left the Club" },
];

/**
 * CURRENT vs FORMER. A current member can sign in; a former one (paused or
 * canceled) can't, and lives in the folded "Former members" list below —
 * the same shape as past events on the This month page. Past due stays
 * current on purpose: their card failed, they haven't left.
 */
const CURRENT: MemberStatus[] = ["active", "trialing", "past_due"];
const isCurrent = (m: Member) => CURRENT.includes(m.status);

/*
  ONE "VIEW" FILTER, replacing separate Status and Sign-in dropdowns. Both
  were about getting in — membership vs. whether the login had ever been
  used — and read as contradicting each other ("Canceled" + "Has signed
  in"). Each view is a question staff ask about CURRENT members — except
  the last three, which show FORMER members in the main table (Geekdom,
  November 2026: the folded list below had no filter of its own).
*/
const VIEWS = [
  { value: "all", label: "All current members" },
  { value: "past_due", label: "Past due" },
  { value: "never", label: "Never signed in" },
  { value: "nologin", label: "No login yet" },
  { value: "comp", label: "Complimentary" },
  // The move from Coworks (lib/transition.ts): linked members whose Stripe customer still has a Coworks plan.
  { value: "coworks", label: "On a Coworks plan" },
  // lib/stripe/refresh.ts: their Club billing ended in Stripe; still current here until a person decides.
  { value: "billing_ended", label: "Club billing ended" },
  { value: "paused", label: "Paused" },
  { value: "canceled", label: "Canceled" },
  { value: "former", label: "All former members" },
] as const;
type View = (typeof VIEWS)[number]["value"];
const FORMER_VIEWS: View[] = ["paused", "canceled", "former"];

/** Plan — Team and Enterprise accounts at a glance. A teammate counts under their team's plan. */
const PLAN_FILTER = [{ value: "all", label: "All plans" }, ...PLANS.map((p) => ({ value: p.id, label: p.name }))];

function inView(m: MemberRow, view: View, coworks: Set<string>): boolean {
  if (view === "coworks") return Boolean(m.stripeCustomerId && coworks.has(m.stripeCustomerId));
  if (view === "billing_ended") return Boolean(m.billingEnded);
  if (view === "paused") return m.status === "inactive";
  if (view === "canceled") return m.status === "canceled";
  if (view === "former") return !isCurrent(m);
  if (view === "past_due") return m.status === "past_due";
  if (view === "never") return m.login.state === "invited";
  if (view === "nologin") return m.login.state === "none";
  if (view === "comp") return compRunning(m.comp);
  return true;
}

/*
  SORTING — in the browser, like the search. Newest first by default; a
  header click flips its column. "Portal" sorts by last sign-in, with
  never-signed-in and no-login after everyone who has.
*/
type Sort = "name" | "plan" | "joined" | "portal";
const NATURAL: Record<Sort, SortDir> = { name: "asc", plan: "asc", joined: "desc", portal: "desc" };

function sortKey(m: MemberRow, by: Sort): string {
  if (by === "name") return m.name.toLowerCase();
  if (by === "plan") return planOf(m.plan).name;
  if (by === "joined") return m.joinedAt ?? "";
  return m.login.state === "active" ? `2${m.login.lastSignIn}` : m.login.state === "invited" ? "1" : "0";
}

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
].map((label, i) => ({ value: String(i + 1).padStart(2, "0"), label }));
const DAYS = Array.from({ length: 31 }, (_, i) => ({
  value: String(i + 1).padStart(2, "0"),
  label: String(i + 1),
}));

function longDate(iso: string | null): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Chicago",
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(iso));
}

function loginLabel(l: LoginState): string {
  if (l.state === "none") return "No login";
  if (l.state === "invited") return "Never signed in";
  return `Signed in ${tableDate(l.lastSignIn)}`;
}

interface Draft {
  id?: string;
  name: string;
  email: string;
  status: string;
  year: string;
  month: string;
  day: string;
  tags: string[];
  notes: string;
  plan: PlanId;
  company: string;
  /** The team they're on (lib/teams.ts) — "" for none. Picked from the dropdown, never typed. */
  teamId: string;
  /** Asked only when staff change the status: why, and whether to email them. */
  exit: ExitAnswer;
  notify: boolean;
}

const NO_EXIT: ExitAnswer = { reason: null, note: "" };

const PLAN_OPTIONS = PLANS.map((p) => ({ value: p.id, label: p.name }));

function blank(): Draft {
  const t = centralParts(new Date().toISOString());
  return { name: "", email: "", status: "active", year: t.year, month: t.month, day: t.day, tags: [], notes: "", plan: "solo", company: "", teamId: "", exit: NO_EXIT, notify: true };
}

function fromRow(m: Member): Draft {
  const j = centralParts(m.joinedAt);
  return {
    id: m.id,
    name: m.name,
    email: m.email,
    // A Stripe-only status shows as itself; staff can't pick it.
    status: m.status,
    year: j.year,
    month: j.month,
    day: j.day,
    tags: m.tags,
    notes: m.notes,
    plan: m.plan,
    company: m.company,
    teamId: m.teamId ?? "",
    exit: NO_EXIT,
    notify: true,
  };
}

/** A team, as the slide-out's dropdown and the list need it (lib/teams.ts). */
export interface TeamOption {
  id: string;
  name: string;
  plan: "team" | "enterprise";
  ownerId: string;
  seats: number | null;
  used: number;
}

export function MembersManager({
  members: pageMembers,
  teams = [],
  perks = [],
  startAdding = false,
  startWith,
  startView,
  startMemberId,
  canManageMoney = false,
  billingViewOnly = false,
  coworksCustomers,
  termsVersion = "",
}: {
  members: MemberRow[];
  /** Team and Enterprise accounts — the slide-out's Team dropdown. */
  teams?: TeamOption[];
  /**
   * Management (lib/auth/roles.ts `members.money`): status, plan,
   * complimentary tags and the Stripe panel's actions. Staff edit the
   * record and see those read-only; the server refuses them regardless.
   */
  canManageMoney?: boolean;
  /** STRIPE_VIEW_ONLY: billing reads, but nothing here may change it (lib/stripe/server.ts). */
  billingViewOnly?: boolean;
  /** Stripe customers with a live Coworks plan (lib/stripe/money.ts) — the "On a Coworks plan" view. Arrives after the page; null when Stripe can't be read. */
  coworksCustomers?: Promise<string[] | null>;
  /** The Terms of Membership's current version (lib/terms-server.ts) — "Agreed" vs "Not agreed yet". */
  termsVersion?: string;
  /** Tag definitions (Settings → Tags & perks) — for the slide-out's "what saving will do". */
  perks?: PerkTag[];
  /** Open "Add a member" straight away — the Overview's quick action (?add=1). */
  startAdding?: boolean;
  /** "Add a member" filled in from a won Team & Enterprise lead. */
  startWith?: { name: string; email: string; company: string; plan: PlanId };
  /** Open on a view — the Overview's links (?view=comp). */
  startView?: string;
  /** `?m=<id>` — open that member's slide-out (admin search results land here). */
  startMemberId?: string;
}) {
  const router = useRouter();
  /*
    WHAT WAS JUST SAVED, SHOWN AT ONCE (Jesse, December 29, 2026: a staff note
    took 5 to 10 seconds to appear). The saved record stands in for the page's
    copy until the page has re-read one at least as new, which then wins.
  */
  const [justSaved, setJustSaved] = React.useState<Record<string, Member>>({});
  const members = React.useMemo(
    () =>
      pageMembers.map((m) => {
        const saved = justSaved[m.id];
        return saved && saved.updatedAt > m.updatedAt ? { ...m, ...saved } : m;
      }),
    [pageMembers, justSaved],
  );
  const [pending, startTransition] = React.useTransition();
  const [query, setQuery] = React.useState("");
  const [view, setView] = React.useState<View>(() => (VIEWS.some((v) => v.value === startView) ? (startView as View) : "all"));
  const [tag, setTag] = React.useState("all");
  const [planFilter, setPlanFilter] = React.useState("all");
  // Bumped after a mailbox or invoice, so Billing history reads Stripe again.
  const [billingVersion, setBillingVersion] = React.useState(0);
  // What the Billing panel found for the open member: when their billing can't be read here, the Mailbox, Invoice and history rows go too.
  const [billingSnap, setBillingSnap] = React.useState<{ id: string; elsewhere: boolean } | null>(null);
  const onBillingSnapshot = React.useCallback((s: StripeSnapshot) => setBillingSnap(s.customerId || s.elsewhere ? { id: s.customerId ?? "", elsewhere: Boolean(s.elsewhere) } : null), []);
  const [formerOpen, setFormerOpen] = React.useState(false);
  const [sort, setSort] = React.useState<{ by: Sort; dir: SortDir }>({ by: "joined", dir: "desc" });
  const sortBy = (by: Sort) => ({
    dir: sort.by === by ? sort.dir : null,
    onClick: () => setSort((s) => (s.by === by ? { by, dir: s.dir === "asc" ? "desc" : "asc" } : { by, dir: NATURAL[by] })),
  });
  const ordered = (list: MemberRow[]) =>
    [...list].sort((a, b) => {
      const c = sortKey(a, sort.by).localeCompare(sortKey(b, sort.by));
      return sort.dir === "asc" ? c : -c;
    });

  const startMember = startMemberId ? members.find((m) => m.id === startMemberId) : undefined;
  const [draft, setDraft] = React.useState<Draft | null>(() => (startAdding ? { ...blank(), ...startWith } : startMember ? fromRow(startMember) : null));
  const [drawerOpen, setDrawerOpen] = React.useState(startAdding || Boolean(startMember));
  const close = React.useCallback(() => setDrawerOpen(false), []);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [notice, setNotice] = React.useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [drawerError, setDrawerError] = React.useState<string | null>(null);
  // READ FIRST, EDIT ON PURPOSE (Jesse, December 2026): a member opens as a record;
  // "Edit" turns Membership, Member and Staff only into fields and brings the Save bar.
  // Billing and Portal act at once, always. Adding someone starts in edit.
  const [recordEdit, setRecordEdit] = React.useState(startAdding);
  const [savedNote, setSavedNote] = React.useState<string | null>(null);
  // Their phone (from the application) and history (lib/admin/member-history-actions.ts).
  const [details, setDetails] = React.useState<{ id: string; phone: string | null; history: HistoryEvent[] } | null>(null);

  const editing = draft?.id ? members.find((m) => m.id === draft.id) ?? null : null;
  const billingElsewhere = Boolean(billingSnap?.elsewhere && billingSnap.id === editing?.stripeCustomerId);

  // Only tags actually in use — an empty list hides the filter entirely.
  const tags = React.useMemo(
    () => [...new Set(members.flatMap((m) => m.tags))].sort(),
    [members],
  );

  const current = React.useMemo(() => members.filter(isCurrent), [members]);
  const coworksIds = useSettled(coworksCustomers);
  const coworksSet = React.useMemo(() => new Set(coworksIds ?? []), [coworksIds]);
  const former = React.useMemo(() => members.filter((m) => !isCurrent(m)), [members]);

  // Search and tag apply to both lists; the view applies to current members.
  const matches = React.useCallback(
    (m: MemberRow) => {
      const q = query.trim().toLowerCase();
      return (
        (!q || m.name.toLowerCase().includes(q) || m.email.includes(q)) &&
        (tag === "all" || m.tags.includes(tag)) &&
        (planFilter === "all" || m.plan === planFilter)
      );
    },
    [query, tag, planFilter],
  );
  // A former view shows former members in the main table, and the fold goes away.
  const formerView = FORMER_VIEWS.includes(view);
  const shownCurrent = (formerView ? former : current).filter((m) => matches(m) && inView(m, view, coworksSet));
  const shownFormer = formerView ? [] : former.filter(matches);

  const filtering = Boolean(query) || view !== "all" || tag !== "all" || planFilter !== "all";
  // A search that finds a former member opens their list — otherwise the
  // only match would be hidden behind a closed fold.
  const formerShown = formerOpen || (Boolean(query.trim()) && shownFormer.length > 0);

  function open(d: Draft) {
    setDraft(d);
    setRecordEdit(!d.id);
    setSavedNote(null);
    setErrors({});
    setDrawerError(null);
    setNotice(null);
    setDrawerOpen(true);
  }

  // Phone and history for the open member — again after a save (the record's updatedAt moves).
  const editingId = editing?.id;
  const editingUpdated = editing?.updatedAt;
  React.useEffect(() => {
    if (!drawerOpen || !editingId) return;
    let live = true;
    memberDetails(editingId)
      .then((d) => live && setDetails({ id: editingId, ...d }))
      .catch(() => live && setDetails({ id: editingId, phone: null, history: [] }));
    return () => {
      live = false;
    };
  }, [drawerOpen, editingId, editingUpdated]);
  const shownDetails = details && details.id === editingId ? details : null;

  // PREVIOUS / NEXT through the list as it's shown (sort and filters), j / k
  // outside a text field — Applications' pattern. Not while editing: unsaved
  // changes would be lost.
  const navList = ordered(shownCurrent);
  const navIndex = editing ? navList.findIndex((m) => m.id === editing.id) : -1;
  const goTo = (step: number) => {
    const next = navIndex >= 0 ? navList[navIndex + step] : undefined;
    if (next) open(fromRow(next));
  };
  // The key handler reads the latest goTo through a ref, kept current after each render.
  const goRef = React.useRef(goTo);
  React.useEffect(() => {
    goRef.current = goTo;
  });
  React.useEffect(() => {
    if (!drawerOpen || recordEdit || !editingId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.closest("input, textarea, select, [contenteditable=true], [role=combobox], [role=listbox]") || t.isContentEditable)) return;
      if (e.key === "j") goRef.current(1);
      if (e.key === "k") goRef.current(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawerOpen, recordEdit, editingId]);

  function startEdit() {
    setSavedNote(null);
    setRecordEdit(true);
  }

  function cancelEdit() {
    if (!editing) return close();
    setDraft(fromRow(editing));
    setErrors({});
    setDrawerError(null);
    setRecordEdit(false);
  }

  function onSave(e: React.FormEvent) {
    e.preventDefault();
    if (!draft) return;
    setDrawerError(null);
    startTransition(async () => {
      const res = await saveMember({
        id: draft.id,
        name: draft.name,
        email: draft.email,
        status: draft.status as MemberStatus,
        year: draft.year,
        month: draft.month,
        day: draft.day,
        tags: draft.tags,
        notes: draft.notes,
        plan: draft.plan,
        company: draft.company,
        // Only for someone who isn't paying for a team: an owner's team changes on Teams.
        ...(editing && !(editing.teamId && !editing.teamOwnerId) ? { teamId: draft.teamId } : {}),
        exitReason: draft.exit.reason,
        exitNote: draft.exit.note,
        notify: draft.notify,
      });
      if (res.ok) {
        if (draft.id) {
          // Saved: back to the record, still open, with what happened said beside it.
          setRecordEdit(false);
          setSavedNote(`Saved.${res.note ? ` ${res.note}` : ""}`);
          // Shown from the save itself; the action re-reads the page behind it.
          const saved = res.member;
          if (saved) {
            setJustSaved((s) => ({ ...s, [saved.id]: saved }));
            setDraft((d) => (d?.id === saved.id ? fromRow(saved) : d));
          }
          return;
        }
        setNotice({ tone: "ok", text: `${draft.name} is a member. They can sign in at /sign-in with ${draft.email}.${res.note ? ` ${res.note}` : ""}` });
        setDrawerOpen(false);
      } else {
        setErrors(res.fieldErrors ?? {});
        if (res.error) setDrawerError(res.error);
        router.refresh();
      }
    });
  }

  function onCreateLogin() {
    if (!editing) return;
    setDrawerError(null);
    startTransition(async () => {
      const res = await createMemberLogin(editing.id);
      if (res.ok) router.refresh();
      else setDrawerError(res.error ?? "Couldn't create the login.");
    });
  }

  const set = <K extends keyof Draft>(k: K) => (v: Draft[K]) =>
    setDraft((d) => (d ? { ...d, [k]: v } : d));

  const thisYear = new Date().getFullYear();
  const YEARS = Array.from({ length: thisYear - 2011 + 1 }, (_, i) => {
    const y = String(thisYear - i);
    return { value: y, label: y };
  });

  const stripeManaged = Boolean(editing?.stripeSubscriptionId);
  // Save is for a change: an untouched record shows Close, not Save.
  const dirty = Boolean(draft && editing && JSON.stringify(draft) !== JSON.stringify(fromRow(editing)));
  // The pinned search bar's height, so the table's sticky header sits just under it (0 below md, where the bar doesn't pin).
  const barRef = React.useRef<HTMLDivElement>(null);
  const [barHeight, setBarHeight] = React.useState(0);
  React.useEffect(() => {
    const el = barRef.current;
    if (!el) return;
    const md = window.matchMedia("(min-width: 768px)");
    const measure = () => setBarHeight(md.matches ? el.offsetHeight : 0);
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    md.addEventListener("change", measure);
    measure();
    return () => {
      ro.disconnect();
      md.removeEventListener("change", measure);
    };
  }, []);
  const statusOptions =
    editing && !EDITABLE_STATUSES.some((s) => s.value === editing.status)
      ? [{ value: editing.status, label: STATUS_LABEL[editing.status] }, ...EDITABLE_STATUSES]
      : EDITABLE_STATUSES;

  return (
    <div className="flex flex-col gap-6" style={{ "--sticky-head": `${barHeight}px` } as React.CSSProperties}>
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="ink" onClick={() => open(blank())} disabled={pending}>
          <Plus className="h-4 w-4" strokeWidth={1.8} />
          Add a member
        </Button>
        {notice && (
          <p
            role={notice.tone === "error" ? "alert" : "status"}
            className={cn("text-sm", notice.tone === "error" ? "text-geekdom-red" : "text-graphite")}
          >
            {notice.text}
          </p>
        )}
      </div>

      {/*
        SEARCH, FILTERS AND THE COUNT STAY PINNED (Jesse, December 2026 — one
        long list, no pages: search and the filters work across everyone, and
        pinned they're never a scroll away). From md up; on a phone the bar
        would eat the screen. The column headers stick just under it
        (--sticky-head, read by Th in admin-ui.tsx).
      */}
      <div ref={barRef} className="-mb-3 flex flex-col gap-3 bg-bone md:sticky md:top-0 md:z-20 md:-mt-3 md:-mb-6 md:pt-3 md:pb-3">
      <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
        <div className="relative min-w-0 flex-1">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            strokeWidth={1.7}
          />
          <label htmlFor="member-search" className="sr-only">
            Search members
          </label>
          <Input
            id="member-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by name or email"
            className="pl-10 pr-10 [&::-webkit-search-cancel-button]:hidden"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center text-muted-foreground hover:text-graphite"
            >
              <X className="h-4 w-4" strokeWidth={1.7} />
            </button>
          )}
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex">
          <Combobox
            name="view"
            label="Which members to show"
            className="sm:w-56"
            options={VIEWS}
            value={view}
            onChange={(v) => setView(v as View)}
          />
          <Combobox name="plan-filter" label="Filter by plan" className="sm:w-40" options={PLAN_FILTER} value={planFilter} onChange={setPlanFilter} searchable={false} />
          {tags.length > 0 && (
            <Combobox
              name="tag-filter"
              label="Filter by tag"
              className="sm:w-44"
              options={[{ value: "all", label: "All tags" }, ...tags.map((t) => ({ value: t, label: t }))]}
              value={tag}
              onChange={setTag}
            />
          )}
        </div>
      </div>

      <p className={cn(ADMIN_LABEL, "text-muted-foreground")}>
        {formerView
          ? `${shownCurrent.length} of ${former.length} former members`
          : filtering
            ? `${shownCurrent.length} of ${current.length} current members`
            : `${current.length} current members`}
      </p>
      </div>

      {members.length === 0 ? (
        <p className="border border-dashed border-border bg-bone-light px-6 py-12 text-sm text-muted-foreground">
          No members yet. Add one here, or they arrive with Geekdom&rsquo;s member
          import and from Stripe checkout.
        </p>
      ) : shownCurrent.length === 0 && shownFormer.length > 0 && filtering ? (
        <p className="text-sm text-muted-foreground">
          No current members match — {shownFormer.length === 1 ? "1 former member" : `${shownFormer.length} former members`} below.
        </p>
      ) : shownCurrent.length === 0 ? (
        <p className="border border-dashed border-border bg-bone-light px-6 py-12 text-sm text-muted-foreground">
          {view === "coworks" && coworksIds === undefined
            ? "Reading billing from Stripe…"
            : view === "coworks" && coworksIds === null
            ? "Couldn't read billing from Stripe just now. Refresh the page to try again."
            : formerView
            ? "No former members match."
            : current.length === 0
            ? "No current members."
            : "No current members match. Clear the search or change the view."}
        </p>
      ) : (
        <MemberList members={ordered(shownCurrent)} sortBy={sortBy} onOpen={(m) => open(fromRow(m))} perks={perks} muted={formerView} />
      )}

      {/*
        FORMER MEMBERS — paused and canceled — folded, like past events. Kept
        rather than deleted: their history, notes and tags stay, and setting
        one back to Active restores their access.
      */}
      {former.length > 0 && !formerView && (
        <details
          open={formerShown}
          onToggle={(e) => setFormerOpen(e.currentTarget.open)}
          className="group/former border-t border-border"
        >
          <summary className="flex cursor-pointer list-none items-center justify-between py-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-clay focus-visible:ring-offset-2 focus-visible:ring-offset-bone [&::-webkit-details-marker]:hidden">
            <span className={cn(ADMIN_LABEL, "text-muted-foreground")}>
              Former members · {filtering && (query || tag !== "all" || planFilter !== "all") ? `${shownFormer.length} of ${former.length}` : former.length}
            </span>
            <ChevronDown
              aria-hidden="true"
              className="h-4 w-4 text-muted-foreground transition-transform duration-200 group-open/former:rotate-180"
              strokeWidth={1.7}
            />
          </summary>
          <p className="pb-3 text-sm text-muted-foreground">
            Paused and canceled members. They can&rsquo;t sign in; set one back to
            Active to restore their access.
          </p>
          {shownFormer.length === 0 ? (
            <p className="pb-6 text-sm text-muted-foreground">No former members match.</p>
          ) : (
            <MemberList members={ordered(shownFormer)} sortBy={sortBy} onOpen={(m) => open(fromRow(m))} perks={perks} muted />
          )}
        </details>
      )}

      <Drawer
        open={drawerOpen}
        onClose={close}
        unsaved={editing ? recordEdit && dirty : Boolean(draft && !draft.id && JSON.stringify(draft) !== JSON.stringify({ ...blank(), ...startWith }) && JSON.stringify(draft) !== JSON.stringify(blank()))}
        title={draft?.id ? editing?.name ?? "Member" : "Add a member"}
        description={
          editing ? (
            <span className="flex flex-col gap-1.5">
              <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span>{editing.email}</span>
                {shownDetails?.phone && <span className="tabular-nums">{shownDetails.phone}</span>}
                <MemberStatusLabel status={editing.status} />
              </span>
              {/* Where to look further: their application (answers, write-up, decision) and their directory profile. */}
              {(editing.applicationId || editing.profile?.listed !== false) && (
                <span className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px]">
                  {editing.applicationId && (
                    <Link href={`/portal/admin/applications/${editing.applicationId}`} target="_blank" className="inline-flex items-center gap-1 text-graphite underline decoration-clay decoration-1 underline-offset-2">
                      Application
                      <ArrowUpRight className="h-3 w-3" strokeWidth={1.7} aria-hidden="true" />
                    </Link>
                  )}
                  {isCurrent(editing) && editing.profile?.listed !== false && (
                    <Link href={`/portal/directory?m=${editing.id}`} target="_blank" className="inline-flex items-center gap-1 text-graphite underline decoration-clay decoration-1 underline-offset-2">
                      Directory profile
                      <ArrowUpRight className="h-3 w-3" strokeWidth={1.7} aria-hidden="true" />
                    </Link>
                  )}
                </span>
              )}
            </span>
          ) : (
            "They can sign in as soon as you add them. No email is sent."
          )
        }
        footer={
          editing && !recordEdit ? (
            // Reading: nothing to save. Close, and step through the list.
            <>
              {navIndex >= 0 && navList.length > 1 && (
                <span className="-ml-3 mr-auto flex items-center gap-1 text-[13px] text-muted-foreground">
                  <Button type="button" variant="ghost" size="sm" onClick={() => goTo(-1)} disabled={navIndex <= 0} aria-label="Previous member (k)">
                    <ChevronLeft className="h-4 w-4" strokeWidth={1.8} />
                  </Button>
                  <span className="tabular-nums">
                    {navIndex + 1} of {navList.length}
                  </span>
                  <Button type="button" variant="ghost" size="sm" onClick={() => goTo(1)} disabled={navIndex >= navList.length - 1} aria-label="Next member (j)">
                    <ChevronRight className="h-4 w-4" strokeWidth={1.8} />
                  </Button>
                </span>
              )}
              <Button type="button" variant="ghost" onClick={close}>
                Close
              </Button>
              <Button
                type="button"
                variant="ink"
                onClick={() => {
                  startEdit();
                  // The fields sit below Billing and Portal: bring them up.
                  window.setTimeout(() => document.getElementById("member-form")?.scrollIntoView({ block: "start" }), 0);
                }}
              >
                Edit
              </Button>
            </>
          ) : (
            <>
              {draft?.id && dirty && <span className="mr-auto text-[13px] text-muted-foreground max-sm:w-full">Unsaved changes</span>}
              <Button type="button" variant="ghost" onClick={editing ? cancelEdit : close} disabled={pending}>
                Cancel
              </Button>
              <Button type="submit" form="member-form" variant="ink" disabled={pending || (Boolean(draft?.id) && !dirty)}>
                {pending ? "Saving…" : draft?.id ? "Save changes" : "Add member"}
              </Button>
            </>
          )
        }
      >
        {draft && (
          <div className="flex flex-col gap-8">
            {/*
              WHAT STAFF OPEN A MEMBER FOR COMES FIRST (Jesse, December 2026):
              are they paying, and have they signed in — Billing, then Portal.
              The editable record follows. An "at a glance" strip of Plan /
              Joined / Portal / Getting started sat above it all and only
              repeated these sections, so it went.
            */}
            {/*
              BILLING FIRST (Jesse, December 2026: the old "Portal and billing"
              list was "really confusing to follow"). One box answers what they
              pay, where, and when the next charge is — each line names its
              source, Club or Coworks — then the actions, then the payments, one
              line each. The portal's own facts sit in their own section below.
            */}
            {editing && (
              <BillingSection
                key={editing.id}
                memberId={editing.id}
                canAct={canManageMoney}
                historyVersion={billingVersion}
                onChanged={() => router.refresh()}
                onSnapshot={onBillingSnapshot}
                rows={
                  <>
                  {editing.billingEnded && (
                    <>
                      <dt className="text-muted-foreground">Ended</dt>
                      <dd className="text-graphite">
                        Club billing ended {compDate(editing.billingEnded.at)}
                        <span className="block text-[13px] text-muted-foreground">Still active here. Confirm whether they&rsquo;re leaving — then set their status under Membership.</span>
                      </dd>
                    </>
                  )}
                  {editing.comp && (
                    <>
                      <dt className="text-muted-foreground">Complimentary</dt>
                      <dd className="text-graphite">
                        {compRunning(editing.comp) ? compLine(editing.comp).replace(/^Complimentary /, "") : `Ended ${compDate(editing.comp.until ?? editing.comp.since)} · ${editing.comp.label}`}
                        {compRunning(editing.comp) && editing.comp.paused && <span className="block text-muted-foreground">Stripe billing paused until then</span>}
                      </dd>
                    </>
                  )}
                  {editing.cancellation && (
                    <>
                      {/* Why they left (or are leaving) — the exit survey, or staff's reason. */}
                      <dt className="text-muted-foreground">{isCurrent(editing) ? "Leaving" : "Left"}</dt>
                      <dd className="text-graphite">
                        {exitReasonLabel(editing.cancellation.reason) ?? "No reason given"}
                        <span className="block text-muted-foreground">
                          {editing.cancellation.by === "member" ? "Cancelled it themselves" : `By ${editing.cancellation.by}`}
                          {" · "}
                          {compDate(editing.cancellation.at)}
                          {editing.cancellation.how === "end_of_period" ? " · at the end of the paid period" : editing.cancellation.how === "now" ? " · effective that day" : ""}
                        </span>
                        {editing.cancellation.note && <span className="mt-1 block whitespace-pre-line">&ldquo;{editing.cancellation.note}&rdquo;</span>}
                      </dd>
                    </>
                  )}
                  </>
                }
                mailboxFact={
                  editing.mailbox ? (
                    <>
                      $50/month · since {compDate(editing.mailbox.since)}
                      {editing.mailbox.separate && <span className="block text-[13px] text-muted-foreground">Billed on its own (their membership isn&rsquo;t billing).</span>}
                    </>
                  ) : (
                    <span className="text-muted-foreground">None</span>
                  )
                }
                mailboxActions={
                  <MailboxControl
                    showFact={false}
                    key={`mb-${editing.id}`}
                    memberId={editing.id}
                    mailbox={editing.mailbox}
                    teammateOf={editing.teamOwnerId ? (members.find((x) => x.id === editing.teamOwnerId)?.name ?? "the team's owner") : null}
                    canAct={canManageMoney && !billingElsewhere}
                    viewOnly={billingViewOnly}
                    onChanged={() => {
                      setBillingVersion((v) => v + 1);
                      router.refresh();
                    }}
                  />
                }
                invoice={
                  canManageMoney && !billingElsewhere ? (
                    <InvoiceComposer
                      viewOnly={billingViewOnly}
                      key={`inv-${editing.id}`}
                      memberId={editing.id}
                      payerName={editing.teamOwnerId ? (members.find((x) => x.id === editing.teamOwnerId)?.name ?? "the team's owner") : null}
                      onChanged={() => {
                        setBillingVersion((v) => v + 1);
                        router.refresh();
                      }}
                    />
                  ) : null
                }
              />
            )}

            {editing && (
              <RecordSection title="Portal">
                <dl className="grid grid-cols-[8.5rem_minmax(0,1fr)] gap-x-4 gap-y-2.5 text-sm">
                  <dt className="text-muted-foreground">Sign-in</dt>
                  <dd className="text-graphite">
                    {editing.login.state === "none"
                      ? "No sign-in account yet"
                      : editing.login.state === "invited"
                        ? "Account ready — they haven't signed in"
                        : `Last signed in ${longDate(editing.login.lastSignIn)}`}
                    {editing.login.state === "none" && (
                      <Button type="button" variant="outline" size="sm" className="mt-2 flex" onClick={onCreateLogin} disabled={pending}>
                        Create login
                      </Button>
                    )}
                  </dd>
                  {/* Getting started (the dashboard checklist) — only once they've opened the portal; before that it says nothing. */}
                  {editing.onboarding.firstSeenAt && (
                    <>
                      <dt className="text-muted-foreground">Getting started</dt>
                      <dd className="text-graphite">{editing.onboarding.done.length >= 4 ? "Done" : `${editing.onboarding.done.length} of 4 steps`}</dd>
                    </>
                  )}
                  {/* How other members see them (lib/directory.ts): listed by default, their headline and topics. */}
                  <dt className="text-muted-foreground">Directory</dt>
                  <dd className="text-graphite">
                    {editing.profile?.listed === false ? (
                      <span className="text-muted-foreground">Hidden — they turned it off</span>
                    ) : (
                      <>
                        Listed
                        {editing.profile?.headline ? (
                          <span className="block text-[13px] text-muted-foreground">&ldquo;{editing.profile.headline}&rdquo;</span>
                        ) : (
                          <span className="text-muted-foreground"> · no headline yet</span>
                        )}
                        {(editing.profile?.askMeAbout?.length ?? 0) > 0 && (
                          <span className="block text-[13px] text-muted-foreground">Ask me about: {editing.profile!.askMeAbout.join(", ")}</span>
                        )}
                      </>
                    )}
                  </dd>
                  <dt className="text-muted-foreground">Invitation</dt>
                  <dd className="text-graphite">
                    {editing.portalInvitedAt ? `Sent ${longDate(editing.portalInvitedAt)}` : "Not sent"}
                    {editing.login.state !== "active" && isCurrent(editing) && (
                      <PortalEmail
                        key={`inv-${editing.id}`}
                        label={editing.portalInvitedAt ? "Resend invitation" : "Send invitation"}
                        confirm={`Email ${editing.name.split(" ")[0]} the member portal invitation at ${editing.email}?`}
                        send={() => sendPortalInvite(editing.id)}
                        onSent={() => router.refresh()}
                      />
                    )}
                  </dd>
                  {/* The Terms of Membership (lib/terms.ts): the portal stays closed until the current version is agreed. */}
                  <dt className="text-muted-foreground">Terms</dt>
                  <dd className="text-graphite">
                    {termsCurrent(editing.terms, termsVersion) ? (
                      `Agreed ${tableDate(editing.terms!.acceptedAt)}`
                    ) : (
                      <>
                        Not agreed yet
                        <span className="block text-[13px] text-muted-foreground">
                          {editing.terms ? `Agreed to an earlier version on ${tableDate(editing.terms.acceptedAt)}. ` : ""}Asked the next time they open the portal.
                          {editing.termsRemindedAt ? ` Reminded ${tableDate(editing.termsRemindedAt)}.` : ""}
                        </span>
                        {/* Only for someone who has used the portal: a first visit asks anyway, and the invitation covers that. */}
                        {editing.login.state === "active" && isCurrent(editing) && (
                          <PortalEmail
                            key={`terms-${editing.id}`}
                            label="Send a reminder"
                            confirm={`Email ${editing.name.split(" ")[0]} that the Terms of Membership need their agreement?`}
                            send={() => sendTermsReminder(editing.id)}
                            onSent={() => router.refresh()}
                          />
                        )}
                      </>
                    )}
                  </dd>
                </dl>
              </RecordSection>
            )}

        {/*
          THE TEAM, for an owner — outside the form above, because it carries
          its own add form (forms can't nest). Built from the list already on
          the page: teammates are the members pointing at this one.
        */}
        {draft && editing && !editing.teamOwnerId && hasTeam(editing.plan) && (
          <div>
            <RecordSection title="Team">
              <TeamCard
                tone="plain"
                team={{
                  ownerName: editing.name,
                  company: editing.company,
                  plan: editing.plan === "enterprise" ? "enterprise" : "team",
                  seats: planOf(editing.plan).seats,
                  teammates: members
                    .filter((m) => m.teamOwnerId === editing.id)
                    .map((m) => ({ id: m.id, name: m.name, email: m.email, status: m.status })),
                }}
                add={(input) => addTeammateForOwner(editing.id, input)}
                remove={(id) => removeTeammateForOwner(editing.id, id)}
              />
            </RecordSection>
          </div>
        )}

            <form id="member-form" onSubmit={onSave} noValidate className="scroll-mt-6 flex flex-col gap-8">
            {editing && !recordEdit ? (
              <MemberRecord member={editing} teams={teams} perks={perks} savedNote={savedNote} onEdit={startEdit} />
            ) : (
            <>
            {/* Adding someone: who they are comes first. */}
            {!editing && (
            <RecordSection title="Member">
              <Row label="Name" htmlFor="m-name" error={errors.name} required>
                <Input
                  id="m-name"
                  value={draft.name}
                  onChange={(e) => set("name")(e.target.value)}
                  aria-invalid={Boolean(errors.name)}
                  {...(draft.id ? {} : { "data-autofocus": true })}
                />
              </Row>
              <Row label="Email" htmlFor="m-email" error={errors.email} required hint="They sign in with it. One membership per email.">
                <Input
                  id="m-email"
                  type="email"
                  inputMode="email"
                  autoComplete="off"
                  value={draft.email}
                  onChange={(e) => set("email")(e.target.value)}
                  aria-invalid={Boolean(errors.email)}
                />
              </Row>
            </RecordSection>
            )}

            <RecordSection title="Membership">
              {/*
                PLAN FIRST, THEN WHICH TEAM (Jesse, December 2026: a Solo member
                was offered a Team dropdown). The team only means something on
                a Team or Enterprise plan, so it appears only then, listing that
                plan's teams (lib/teams.ts) — or "their own", where they pay
                for the account and it's named after their company. Someone who
                PAYS for a team sees both read-only: they change on Members →
                Teams. A teammate leaves by going back to Solo.
              */}
              {editing && editing.teamId && !editing.teamOwnerId ? (
                <>
                  <Row label="Plan" htmlFor="m-team-link">
                    <span className="mt-2.5 block text-sm text-graphite">{planOf(editing.plan).name}</span>
                  </Row>
                  <Row label="Team" htmlFor="m-team-link" hint="They pay for this team. Its plan, seats and name change on Members → Teams.">
                    <Link id="m-team-link" href="/portal/admin/members/teams" className={cn(LINK_ARROW, "mt-2.5 text-sm")}>
                      {teams.find((t) => t.id === editing.teamId)?.name ?? "Their team"}
                      <ArrowRight aria-hidden="true" className={ARROW.internal} />
                    </Link>
                  </Row>
                </>
              ) : (
                <>
                  <Row
                    label="Plan"
                    htmlFor="m-plan"
                    error={errors.plan}
                    hint={
                      editing?.teamOwnerId && draft.plan === "solo"
                        ? "On save they come off the team, and their membership ends — they can rejoin on their own plan."
                        : editing && !canManageMoney
                          ? "Geekdom management changes plans."
                          : undefined
                    }
                  >
                    <Combobox
                      id="m-plan"
                      name="plan"
                      options={PLAN_OPTIONS}
                      value={draft.plan}
                      onChange={(v) => {
                        const plan = v as PlanId;
                        set("plan")(plan);
                        // A team belongs to one plan: leaving it for Solo, or for a plan the chosen team isn't on, clears the team.
                        if (plan === "solo" || (draft.teamId && teams.find((t) => t.id === draft.teamId)?.plan !== plan)) set("teamId")("");
                      }}
                      searchable={false}
                      disabled={Boolean(editing) && !canManageMoney}
                    />
                  </Row>
                  {editing && draft.plan !== "solo" && (
                    <Row
                      label="Team"
                      htmlFor="m-team"
                      error={errors.teamId}
                      hint={
                        draft.teamId && draft.teamId !== (editing.teamId ?? "")
                          ? "On save they join the team: its plan and access become theirs, and we email them."
                          : !draft.teamId && !editing.teamOwnerId && draft.plan !== editing.plan
                            ? `On save they pay for their own ${planOf(draft.plan).name} account, named after their company.`
                            : undefined
                      }
                    >
                      <Combobox
                        id="m-team"
                        name="team"
                        label="Team"
                        options={[
                          // A teammate can't become an owner from here; they leave by going back to Solo.
                          ...(editing.teamOwnerId ? [] : [{ value: "", label: `Their own ${planOf(draft.plan).name} account — they pay` }]),
                          ...teams
                            .filter((t) => t.plan === draft.plan && t.ownerId !== editing.id)
                            .map((t) => ({ value: t.id, label: `${t.name} · ${t.seats === null ? `${t.used} people` : `${t.used} of ${t.seats} seats`}` })),
                        ]}
                        value={draft.teamId}
                        onChange={set("teamId")}
                        disabled={!canManageMoney}
                      />
                    </Row>
                  )}
                  {/* On Team or Enterprise this NAMES the new team record (lib/teams.ts ensureTeamFor) — said so in the label; Solo keeps "Company". */}
                  {!editing?.teamOwnerId && !draft.teamId && (draft.plan !== "solo" || draft.company) && (
                    <Row
                      label={draft.plan === "team" ? "Team name" : draft.plan === "enterprise" ? "Account name" : "Company"}
                      htmlFor="m-company"
                      error={errors.company}
                      hint={draft.plan !== "solo" ? "Names their team. Everyone on it carries this name; rename it later on Members → Teams." : undefined}
                    >
                      <Input
                        id="m-company"
                        value={draft.company}
                        onChange={(e) => set("company")(e.target.value)}
                        autoComplete="off"
                        placeholder={draft.plan !== "solo" && draft.name ? `${draft.name.trim()}'s team` : undefined}
                      />
                    </Row>
                  )}
                </>
              )}
              <Row
                label="Status"
                htmlFor="m-status"
                error={errors.status}
                hint={
                  stripeManaged
                    ? "Billed through Stripe — follows their subscription."
                    : editing && !canManageMoney
                      ? "Management pauses, cancels and reactivates memberships."
                      : "Paused or canceled members can't sign in; Active restores access."
                }
              >
                <Combobox id="m-status" name="status" options={statusOptions} value={draft.status} onChange={set("status")} disabled={stripeManaged || (Boolean(editing) && !canManageMoney)} />
              </Row>
              {/*
                A STATUS CHANGE says what it will do: ending asks why (the
                exit survey's reasons) and both directions offer the email —
                on by default, so nobody is locked out without a word.
              */}
              {editing && !stripeManaged && draft.status !== editing.status && (
                <div className="flex flex-col gap-4 border-l-2 border-clay bg-bone-light px-4 py-3 sm:ml-[calc(8.5rem+1rem)]">
                  {(draft.status === "inactive" || draft.status === "canceled") && (
                    <ExitSurvey value={draft.exit} onChange={set("exit")} audience="staff" />
                  )}
                  <Switch
                    checked={draft.notify}
                    onChange={set("notify")}
                    label={`Email ${draft.name.split(" ")[0] || "them"}${!editing.teamOwnerId && hasTeam(draft.plan) && members.some((x) => x.teamOwnerId === editing.id) ? " and their team" : ""} ${
                      draft.status === "canceled" ? "that the membership has ended" : draft.status === "inactive" ? "that the membership is paused" : "that it's active again"
                    }`}
                  />
                </div>
              )}
              <Row label="Member since" htmlFor="m-month" error={errors.day ?? errors.month ?? errors.year} required>
                <div className="grid grid-cols-[1.4fr_1fr_1fr] gap-2">
                  <Combobox id="m-month" name="month" label="Member since — month" options={MONTHS} value={draft.month} onChange={set("month")} searchable={false} />
                  <Combobox name="day" label="Member since — day" options={DAYS} value={draft.day} onChange={set("day")} searchable={false} invalid={Boolean(errors.day)} />
                  <Combobox name="year" label="Member since — year" options={YEARS} value={draft.year} onChange={set("year")} />
                </div>
              </Row>
            </RecordSection>

            {editing && (
            <RecordSection title="Member">
              <Row label="Name" htmlFor="m-name" error={errors.name} required>
                <Input
                  id="m-name"
                  value={draft.name}
                  onChange={(e) => set("name")(e.target.value)}
                  aria-invalid={Boolean(errors.name)}
                  {...(draft.id ? {} : { "data-autofocus": true })}
                />
              </Row>
              <Row label="Email" htmlFor="m-email" error={errors.email} required hint="They sign in with it. One membership per email.">
                <Input
                  id="m-email"
                  type="email"
                  inputMode="email"
                  autoComplete="off"
                  value={draft.email}
                  onChange={(e) => set("email")(e.target.value)}
                  aria-invalid={Boolean(errors.email)}
                />
              </Row>
            </RecordSection>
            )}

            <RecordSection title="Staff only" note="Never shown to the member.">
              {/* Label left, control right — the same Row as every other section. */}
              <Row
                label="Tags"
                htmlFor="m-tags"
                error={errors.tags}
                hint={
                  canManageMoney
                    ? "Tags are created in Tags & perks, where each one's discount or complimentary time is set."
                    : "Tags are created in Tags & perks. Complimentary tags are applied by Geekdom management."
                }
              >
                <TagPicker
                  value={draft.tags}
                  onChange={set("tags")}
                  defs={perks}
                  canCreate={canManageMoney}
                  locked={canManageMoney ? [] : perks.filter(isPerk).map((p) => p.name)}
                />
                <PerkPreview tags={draft.tags} before={editing?.tags ?? []} comp={editing?.comp ?? null} perks={perks} paying={Boolean(editing?.stripeSubscriptionId)} />
              </Row>
              <Row label="Notes" htmlFor="m-notes" error={errors.notes}>
                <Textarea id="m-notes" value={draft.notes} onChange={(e) => set("notes")(e.target.value)} className="min-h-24" />
              </Row>
            </RecordSection>

            </>
            )}
            {editing && (
              <p className="text-[13px] text-muted-foreground">
                Added by {{ admin: "staff", import: "the member import", application: "an approved application", team: "their team", stripe: "Stripe checkout" }[editing.source]}
              </p>
            )}

            {drawerError && (
              <p role="alert" className="text-sm text-geekdom-red">
                {drawerError}
              </p>
            )}
            </form>

            {/* What has happened to them — the application, the record and the activity log, newest first. */}
            {editing && <MemberHistory history={shownDetails?.history} />}
          </div>
        )}
      </Drawer>
    </div>
  );
}

function MemberList({
  members,
  onOpen,
  sortBy,
  muted = false,
  perks = [],
}: {
  members: MemberRow[];
  perks?: PerkTag[];
  onOpen: (m: MemberRow) => void;
  sortBy: (by: Sort) => { dir: SortDir | null; onClick: () => void };
  muted?: boolean;
}) {
  return (
    <Table className={cn(muted && "opacity-75")}>
      <thead>
        <tr>
          <Th sort={sortBy("name")}>Name</Th>
          <Th className="hidden w-[24%] md:table-cell">Email</Th>
          <Th className="hidden w-28 lg:table-cell" sort={sortBy("plan")}>Plan</Th>
          <Th className="hidden w-32 md:table-cell" sort={sortBy("joined")}>Joined</Th>
          <Th className="hidden w-40 lg:table-cell" sort={sortBy("portal")}>Portal</Th>
          <Th className="w-28">Status</Th>
        </tr>
      </thead>
      <tbody>
        {members.map((m) => (
          <Tr key={m.id}>
            <Td>
              <span className="flex min-w-0 items-center gap-2">
                <span className="truncate">
                  <RowButton onClick={() => onOpen(m)}>{m.name}</RowButton>
                </span>
                {/* Tags inline, so a tagged row is no taller than any other. */}
                {m.tags.map((t) => (
                  <span key={t} className={cn(ADMIN_CHIP, "hidden sm:inline-flex")}>
                    {perks.find((p) => p.name === t)?.label ?? t}
                  </span>
                ))}
              </span>
            </Td>
            <Td className="hidden text-muted-foreground md:table-cell">{m.email}</Td>
            <Td className="hidden lg:table-cell">
              {planOf(m.plan).name}
              {m.teamOwnerId && <span className="text-muted-foreground"> · {m.company || "teammate"}</span>}
              {compRunning(m.comp) && <span className="text-muted-foreground"> · complimentary</span>}
            </Td>
            <Td className="hidden tabular-nums text-muted-foreground md:table-cell">{tableDate(m.joinedAt)}</Td>
            <Td className="hidden text-muted-foreground lg:table-cell">{loginLabel(m.login)}</Td>
            <Td>
              <MemberStatusLabel status={m.status} />
            </Td>
          </Tr>
        ))}
      </tbody>
    </Table>
  );
}

/*
  THE MEMBER RECORD'S PARTS. A section is a sentence-case heading over a
  hairline (the admin's labels, not the shared FieldGroup's mono legend);
  a row puts its label on the left and its control on the right, so the
  record reads like Linear's properties panel rather than a stacked form.
  Below sm the label sits above.
*/
function RecordSection({ title, note, children }: { title: string; note?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section>
      <div className="mb-4 flex items-baseline justify-between gap-4 border-b border-border pb-2">
        <h3 className={cn(ADMIN_LABEL, "shrink-0 whitespace-nowrap text-graphite")}>{title}</h3>
        {note && <div className="text-[13px] text-muted-foreground">{note}</div>}
      </div>
      <div className="flex flex-col gap-4">{children}</div>
    </section>
  );
}

function Row({
  label,
  htmlFor,
  error,
  hint,
  required = false,
  children,
}: {
  label: string;
  htmlFor: string;
  error?: string;
  hint?: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  const id = `${htmlFor}-msg`;
  return (
    <div className="grid gap-1.5 sm:grid-cols-[8.5rem_minmax(0,1fr)] sm:items-start sm:gap-4">
      <label htmlFor={htmlFor} className="text-sm text-muted-foreground sm:pt-3">
        {label}
        {required && <span className="text-geekdom-red"> *</span>}
      </label>
      <div className="min-w-0">
        {children}
        {(error || hint) && (
          <p id={id} className={cn("mt-1.5 text-[13px]", error ? "text-geekdom-red" : "text-muted-foreground")}>
            {error ?? hint}
          </p>
        )}
      </div>
    </div>
  );
}

/*
  TAGS ARE PICKED, NEVER TYPED (Jesse, November 2026). A tag exists to turn
  on a discount or a complimentary membership, so every tag is created in
  Settings → Tags & perks, and here staff choose from that list. A tag the
  member already carries that isn't defined there (from before this rule)
  stays as a chip until someone removes it. Picking from a Combobox — the
  custom dropdown, never a native <select>.
*/
function TagPicker({
  value,
  onChange,
  defs,
  locked = [],
  canCreate = false,
}: {
  value: string[];
  onChange: (tags: string[]) => void;
  /** The tags defined in Tags & perks — the only ones that can be added. */
  defs: PerkTag[];
  /** Tags this person can't add or remove — complimentary tags, for Staff. */
  locked?: string[];
  /** Management: a link to create one. Staff can't, so they don't see it. */
  canCreate?: boolean;
}) {
  const router = useRouter();
  // Back from the Tags & perks tab: re-read, so the new tag is in the list.
  // router.refresh() keeps this half-filled form as it is.
  const [away, setAway] = React.useState(false);
  React.useEffect(() => {
    if (!away) return;
    const back = () => {
      setAway(false);
      router.refresh();
    };
    window.addEventListener("focus", back, { once: true });
    return () => window.removeEventListener("focus", back);
  }, [away, router]);
  const labelOf = (t: string) => defs.find((d) => d.name === t)?.label ?? t;
  const options = defs
    .filter((d) => !value.includes(d.name) && !locked.includes(d.name))
    .map((d) => ({ value: d.name, label: d.effect !== "none" ? `${d.label} — ${perkSummary(d).toLowerCase()}` : d.label }));

  return (
    <div className="flex flex-col gap-2">
      {value.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {value.map((t) => (
            <span key={t} className="inline-flex items-center gap-1 border border-border bg-bone px-2 py-0.5 text-sm text-graphite">
              {labelOf(t)}
              {!locked.includes(t) && (
                <button
                  type="button"
                  onClick={() => onChange(value.filter((x) => x !== t))}
                  aria-label={`Remove tag ${labelOf(t)}`}
                  className="text-muted-foreground hover:text-graphite"
                >
                  <X className="h-3 w-3" strokeWidth={2} />
                </button>
              )}
            </span>
          ))}
        </div>
      )}
      {defs.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No tags yet. They&rsquo;re created in{" "}
          <Link href="/portal/admin/tags" className="text-graphite underline decoration-clay decoration-1 underline-offset-2">
            Tags &amp; perks
          </Link>
          .
        </p>
      ) : options.length > 0 ? (
        <Combobox
          id="m-tags"
          name="tag-picker"
          options={options}
          value=""
          onChange={(t) => t && onChange([...value, t])}
          placeholder="Add a tag…"
          searchable={options.length > 7}
        />
      ) : (
        <p className="text-sm text-muted-foreground">Every tag you can add is on this member.</p>
      )}
      {canCreate && defs.length > 0 && (
        <a
          href="/portal/admin/tags?new=1"
          target="_blank"
          rel="noopener"
          onClick={() => setAway(true)}
          className="inline-flex items-center gap-1 self-start text-sm text-graphite underline decoration-clay decoration-1 underline-offset-2"
        >
          New tag in Tags &amp; perks
          <ArrowUpRight aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.7} />
        </a>
      )}
    </div>
  );
}

/*
  WHAT SAVING WILL DO, for perk tags (lib/perks.ts) — said before the save,
  in plain words, so a tag that gives a year away is never a surprise.
*/
function PerkPreview({
  tags,
  before,
  comp,
  perks,
  paying,
}: {
  tags: string[];
  before: string[];
  comp: Member["comp"];
  perks: PerkTag[];
  paying: boolean;
}) {
  const running = compActive(comp);
  if (running && comp && !tags.includes(comp.tag)) {
    return (
      <p className="mt-2 border-l-2 border-clay bg-bone-light px-3 py-2 text-[13px] text-graphite">
        Saving ends their complimentary membership today
        {comp.paused ? " and resumes their Stripe billing" : paying && comp.until ? `. If their billing is set to start ${compDate(comp.until)}, it starts in 7 days instead, and we email them the date` : ""}.
      </p>
    );
  }
  if (running) return null;
  const added = tags.filter((t) => !before.includes(t)).map((t) => perks.find((p) => p.name === t)).filter(isPerk);
  if (!added.length) return null;
  const p = added[0];
  const until = compUntil(p, new Date());
  return (
    <p className="mt-2 border-l-2 border-clay bg-bone-light px-3 py-2 text-[13px] text-graphite">
      Saving makes their membership complimentary {until ? `until ${compDate(until.toISOString())}` : "with no end date"} ({p.label})
      {paying ? `, and pauses their Stripe billing ${until ? "until then" : ""}` : ""}.
    </p>
  );
}

/*
  STRIPE, FOR STAFF (lib/admin/stripe-actions.ts) — read when the slide-out
  opens: the linked customer, the card on file, the Club subscription, and
  any OTHER active plan (Coworks' Community Membership). Two actions:
  LINK (by email or cus_… — for members whose Stripe email differs) and
  START CLUB BILLING on the card on file, today or on a date (Stripe holds
  the first charge until then). Staff time it to the day their Coworks plan
  ends, then end that plan in Coworks — so nobody is billed twice.
*/
const SOON_YEARS = [0, 1, 2].map((n) => {
  const y = String(new Date().getFullYear() + n);
  return { value: y, label: y };
});

/*
  BILLING, IN ONE PLACE (Jesse, December 2026 — the old rows were "really
  confusing to follow"). Top to bottom:

    · a BOX that answers what they pay, where, and when: Club (or "Not
      started yet"), each Coworks plan with its price and next charge, the
      card, the mailbox — every line names its source;
    · the ACTIONS (Management, and not on a view-only copy): start Club
      billing on the card on file, cancel or keep it, link by email/cus_…;
    · PAYMENTS, one line each — date, what it was for, amount, status, one
      link — newest three, the rest behind "Show all".

  The reads: stripeSnapshot (the box) and memberBilling — the member's own
  Manage billing read (getBilling) — for the payments. READ ONLY below the
  box: nothing in Payments moves money.
*/
const PAYMENTS_SHOWN = 3;

const payDate = (iso: string) => {
  const d = new Date(iso);
  const thisYear = d.getFullYear() === new Date().getFullYear();
  return new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", month: "short", day: "numeric", ...(thisYear ? {} : { year: "numeric" }) }).format(d);
};

const STATUS_WORD: Record<string, string> = { paid: "Paid", open: "Due", void: "Void", uncollectible: "Unpaid", draft: "Draft" };

function Payments({ memberId }: { memberId: string }) {
  const [b, setB] = React.useState<BillingView | null | undefined>(undefined);
  const [failed, setFailed] = React.useState(false);
  const [all, setAll] = React.useState(false);
  React.useEffect(() => {
    memberBilling(memberId)
      .then(setB)
      .catch(() => setFailed(true));
  }, [memberId]);

  if (failed) return <p className="text-sm text-muted-foreground">Couldn&rsquo;t reach Stripe for their payments just now.</p>;
  if (b === undefined) return <p className="text-sm text-muted-foreground">Reading payments…</p>;
  if (b === null) return null;

  // A $0 "paid" line (a trial's opening invoice) isn't a payment anyone needs to read.
  const list = b.invoices.filter((i) => !(i.status === "paid" && /^\$0(\.00)?$/.test(i.amount)));
  const shown = all ? list : list.filter((inv, i) => i < PAYMENTS_SHOWN || inv.status === "open");
  const lastPaid = list.find((i) => i.status === "paid");

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-4">
        <h4 className="text-[13px] font-medium text-graphite">Payments</h4>
        <span className="text-[13px] text-muted-foreground">{lastPaid ? `Last paid ${lastPaid.amount} on ${payDate(lastPaid.date)}` : "No payments yet"}</span>
      </div>
      {b.state === "past_due" && (
        // The one red line: a failed charge is the thing staff open this for.
        <p className="border border-dashed border-geekdom-red px-3 py-2 text-sm text-graphite">
          <span className="text-geekdom-red">Past due</span>
          {b.open ? ` · ${b.open.amount} owed` : ""} — Stripe retries the card, and they&rsquo;ve been emailed to update it. They keep access meanwhile.
        </p>
      )}
      {list.length > 0 && (
        <ul className="border-t border-border text-sm">
          {shown.map((inv) => {
            const what = inv.otherPlan ? `${inv.otherPlan} (Coworks)` : inv.label === "Mailbox" ? "Mailbox" : inv.label ? inv.label : "Club membership";
            const href = inv.status === "paid" ? (inv.hosted ?? inv.pdf) : (inv.pdf ?? inv.hosted);
            return (
              <li key={inv.id} className="grid grid-cols-[4.75rem_minmax(0,1fr)_auto_3.25rem_1rem] items-center gap-x-3 border-b border-border py-2">
                <span className="tabular-nums text-muted-foreground">{payDate(inv.date)}</span>
                <span className="truncate text-graphite" title={inv.number ? `${what} · ${inv.number}` : what}>
                  {what}
                </span>
                <span className="text-right tabular-nums text-graphite">{inv.amount}</span>
                <span className={cn("text-[13px]", inv.status === "open" ? "text-geekdom-red" : "text-muted-foreground")}>{STATUS_WORD[inv.status] ?? inv.status}</span>
                {href ? (
                  <a href={href} target="_blank" rel="noreferrer noopener" aria-label={`${inv.status === "paid" ? "Receipt" : "Invoice"} for ${what}, ${payDate(inv.date)}`} className="text-muted-foreground hover:text-graphite">
                    <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.7} aria-hidden="true" />
                  </a>
                ) : (
                  <span />
                )}
              </li>
            );
          })}
        </ul>
      )}
      {list.length > shown.length ? (
        <button type="button" onClick={() => setAll(true)} className="self-start text-sm text-graphite underline decoration-clay decoration-1 underline-offset-4">
          Show all {list.length} payments
        </button>
      ) : all && list.length > PAYMENTS_SHOWN ? (
        <button type="button" onClick={() => setAll(false)} className="self-start text-sm text-graphite underline decoration-clay decoration-1 underline-offset-4">
          Show fewer
        </button>
      ) : null}
      {all && b.olderInvoices && <p className="text-[13px] text-muted-foreground">Older payments are in Stripe.</p>}
    </div>
  );
}

function BillingSection({
  memberId,
  canAct,
  historyVersion,
  onChanged,
  onSnapshot,
  rows,
  mailboxFact,
  mailboxActions,
  invoice,
}: {
  memberId: string;
  canAct: boolean;
  historyVersion: number;
  onChanged: () => void;
  onSnapshot?: (s: StripeSnapshot) => void;
  /** Record facts that belong beside billing: a complimentary period, why they're leaving. */
  rows: React.ReactNode;
  /** The Mailbox row's fact: "None" or "$50/month · since …". */
  mailboxFact: React.ReactNode;
  /** Add / remove, with its review — in the actions strip. */
  mailboxActions: React.ReactNode;
  invoice: React.ReactNode;
}) {
  const [snap, setSnap] = React.useState<StripeSnapshot | null>(null);
  const [failed, setFailed] = React.useState(false);
  const [suggestion, setSuggestion] = React.useState<StripeSuggestion | null>(null);
  const [starting, setStarting] = React.useState(false);
  // Move to Club billing: the review, read when it opens.
  const [moving, setMoving] = React.useState<MovePlan | { ok: false; message: string } | "loading" | null>(null);
  const [undoing, setUndoing] = React.useState(false);
  const [when, setWhen] = React.useState<"now" | "date">("now");
  const today = new Date();
  const [date, setDate] = React.useState({ month: String(today.getMonth() + 1).padStart(2, "0"), day: String(today.getDate()).padStart(2, "0"), year: String(today.getFullYear()) });
  const [msg, setMsg] = React.useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = React.useTransition();
  // Cancelling from here (Management): when, and why — the exit survey's list.
  const [cancelling, setCancelling] = React.useState(false);
  const [endWhen, setEndWhen] = React.useState<"end_of_period" | "now">("end_of_period");
  const [exit, setExit] = React.useState<ExitAnswer>({ reason: null, note: "" });

  const load = React.useCallback(() => {
    stripeSnapshot(memberId)
      .then((s) => {
        setSnap(s);
        onSnapshot?.(s);
        // Not linked: look for them in Stripe (read only) — a quiet extra, never an error.
        if (s.configured && !s.customerId && !s.elsewhere)
          stripeSuggestion(memberId)
            .then(setSuggestion)
            .catch(() => setSuggestion(null));
        else setSuggestion(null);
      })
      .catch(() => setFailed(true));
  }, [memberId, onSnapshot]);
  React.useEffect(() => {
    load();
  }, [load]);

  function after(res: { ok: boolean; message: string }, done: () => void) {
    setMsg({ ok: res.ok, text: res.message });
    if (res.ok) {
      done();
      load();
      onChanged();
    }
  }
  const runCancel = (fn: () => Promise<{ ok: boolean; message: string }>) => startTransition(async () => after(await fn(), () => setCancelling(false)));
  const link = (customerId: string) => startTransition(async () => after(await linkStripe(memberId, customerId), () => setSuggestion(null)));
  const openMove = () => {
    setMsg(null);
    setMoving("loading");
    previewMoveToClub(memberId)
      .then(setMoving)
      .catch(() => setMoving({ ok: false, message: "Couldn't read their billing." }));
  };
  const move = () => startTransition(async () => after(await moveToClubBilling(memberId), () => setMoving(null)));
  const start = () => {
    const iso = when === "now" ? "now" : `${date.year}-${date.month}-${date.day}T18:00:00.000Z`;
    startTransition(async () => after(await startClubBilling(memberId, iso), () => setStarting(false)));
  };

  const linked = Boolean(snap?.customerId && !snap.elsewhere);
  const act = Boolean(snap && canAct && !snap.viewOnly);

  const note =
    snap && linked ? (
      <span className="flex items-center gap-3">
        {snap.viewOnly && <span>View only</span>}
        <a
          href={`https://dashboard.stripe.com/customers/${snap.customerId}`}
          target="_blank"
          rel="noreferrer noopener"
          className="inline-flex items-center gap-1 text-graphite underline decoration-clay decoration-1 underline-offset-2"
        >
          Open in Stripe
          <ExternalLink className="h-3 w-3" strokeWidth={1.7} aria-hidden="true" />
        </a>
      </span>
    ) : undefined;

  const ROW_DT = "text-muted-foreground";
  /*
    THE BILLING BOX (Jesse, December 2026 — "why is new invoice outside, not
    part of it"): the facts on top, and every billing ACTION in one strip
    along the box's foot, inside the same border — start or cancel Club
    billing, the mailbox, a new invoice. Each opens its form or review in
    place. Payments follow the box.
  */
  const box = (inner: React.ReactNode, actions?: React.ReactNode) => (
    <div className="border border-border bg-bone-light text-sm">
      <dl className="grid grid-cols-[6.75rem_minmax(0,1fr)] gap-x-4 gap-y-2 px-4 py-3">{inner}</dl>
      {actions && <div className="flex flex-col items-stretch gap-2.5 border-t border-border px-4 py-3">{actions}</div>}
    </div>
  );
  const ACTION = "self-start text-sm text-graphite underline decoration-clay decoration-1 underline-offset-2";
  const LIVE_ONLY = "Available on the live site, once Club billing moves from Coworks.";

  return (
    <RecordSection title="Billing" note={note}>
      {failed ? (
        <p className="text-sm text-muted-foreground">Couldn&rsquo;t reach Stripe just now.</p>
      ) : !snap ? (
        <p className="text-sm text-muted-foreground">Reading their billing…</p>
      ) : !snap.configured ? (
        <>
          <p className="text-sm text-muted-foreground">Stripe isn&rsquo;t connected on this copy of the site.</p>
          {box(
            <>
              <dt className={ROW_DT}>Mailbox</dt>
              <dd className="text-graphite">{mailboxFact}</dd>
              {rows}
            </>,
          )}
        </>
      ) : snap.elsewhere ? (
        <p className="text-sm leading-relaxed text-muted-foreground">
          Their billing is on Geekdom&rsquo;s Stripe account, which this copy of the site doesn&rsquo;t read (it&rsquo;s set up for testing). Open them
          on staging or the live site to see their card and payments.
        </p>
      ) : linked ? (
        <>
          {box(
            <>
              <dt className={ROW_DT}>Club</dt>
              <dd className="text-graphite">
                {snap.club ? (
                  <>
                    {snap.club.price}
                    <span className="text-muted-foreground">
                      {" "}
                      · {snap.club.canceling ? "ends" : snap.club.status === "trialing" ? "billing starts" : "next charge"} {snap.club.next ? compDate(snap.club.next) : "—"}
                      {snap.club.fromCoworks && " · set up by Coworks"}
                    </span>
                  </>
                ) : (
                  <span className="text-muted-foreground">Not started yet</span>
                )}
              </dd>
              {snap.otherPlans.map((p, i) => (
                <React.Fragment key={i}>
                  <dt className={ROW_DT}>Coworks</dt>
                  <dd className="text-graphite">
                    {p.name} · {p.price}
                    <span className="text-muted-foreground">
                      {" "}
                      · {p.status === "past_due" ? "past due" : `${p.ending ? "ends" : "next charge"} ${p.next ? compDate(p.next) : "—"}`}
                    </span>
                  </dd>
                </React.Fragment>
              ))}
              <dt className={ROW_DT}>Card</dt>
              <dd className={snap.card ? "text-graphite" : "text-muted-foreground"}>{snap.card ?? "None on file"}</dd>
              <dt className={ROW_DT}>Mailbox</dt>
              <dd className="text-graphite">{mailboxFact}</dd>
              {rows}
            </>,
            canAct ? (
              <>
                {/* Club billing: start it, keep it, or end it — Management; on a view-only copy, shown and switched off. */}
                {snap.club && snap.club.canceling && (
                  act ? (
                    <button type="button" className={ACTION} disabled={pending} onClick={() => runCancel(() => keepClubBilling(memberId))}>
                      {pending ? "Saving…" : "Keep their membership"}
                    </button>
                  ) : (
                    <span className="text-[13px] text-muted-foreground">Keep their membership · {LIVE_ONLY}</span>
                  )
                )}
                {/* UNDO A MOVE — until their first charge here; the Move from Coworks page has it too. */}
                {snap.club?.undoMoveBy &&
                  act &&
                  (undoing ? (
                    <div className="flex flex-col gap-3 border border-border bg-bone p-3 text-sm">
                      <p className="text-graphite">Put them back on Coworks billing? Their Coworks plan renews as before, and Club billing never starts. Nothing is charged, and no email goes to them.</p>
                      <div className="flex items-center gap-3">
                        <Button type="button" variant="ink" size="sm" disabled={pending} onClick={() => startTransition(async () => after(await undoMoveToClub(memberId), () => setUndoing(false)))}>
                          {pending ? "Undoing…" : "Undo — keep Coworks"}
                        </Button>
                        <button type="button" onClick={() => setUndoing(false)} className="text-sm text-muted-foreground underline underline-offset-2">
                          Not now
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button type="button" className={ACTION} onClick={() => setUndoing(true)} disabled={pending}>
                      Undo the move from Coworks… <span className="text-muted-foreground">(until {compDate(snap.club.undoMoveBy)})</span>
                    </button>
                  ))}
                {/* MOVE TO CLUB BILLING — a Club plan Coworks set up, onto the site's own billing (stripe-actions.ts). */}
                {snap.club && snap.club.fromCoworks && !snap.club.canceling && !moving && (
                  <button type="button" className={ACTION} onClick={openMove} disabled={pending}>
                    Move to Club billing…
                  </button>
                )}
                {moving && (
                  <div className="flex flex-col gap-3 border border-border bg-bone p-3 text-sm">
                    {moving === "loading" ? (
                      <p className="text-muted-foreground">Reading their Coworks plan…</p>
                    ) : !moving.ok ? (
                      <p role="alert" className="text-geekdom-red">
                        {moving.message}
                      </p>
                    ) : (
                      <>
                        <p className="font-medium text-graphite">Move {moving.name.split(" ")[0]} off Coworks billing</p>
                        <dl className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-x-3 gap-y-1.5">
                          <dt className="text-muted-foreground">Now</dt>
                          <dd className="text-graphite">
                            Coworks · {moving.coworks.items.join(" + ")}
                            {moving.coworks.collection === "invoice" && <span className="text-muted-foreground"> · paid by emailed invoice</span>}
                          </dd>
                          <dt className="text-muted-foreground">From {compDate(moving.startsOn)}</dt>
                          <dd className="text-graphite">
                            Club {moving.plan} · {moving.newPrice} on {moving.card}, charged automatically
                          </dd>
                          <dt className="text-muted-foreground">Pays now</dt>
                          <dd className="font-medium text-graphite">{moving.paysNow}</dd>
                          <dt className="text-muted-foreground">Will pay</dt>
                          <dd className="font-medium text-graphite">{moving.paysAfter}</dd>
                          {moving.carries.length > 0 && (
                            <>
                              <dt className="text-muted-foreground">Moves too</dt>
                              <dd className="text-graphite">{moving.carries.join(", ")} — on the same Club billing, same price</dd>
                            </>
                          )}
                          {moving.alsoEnding.length > 0 && (
                            <>
                              <dt className="text-muted-foreground">Also ends</dt>
                              <dd className="text-graphite">
                                {moving.alsoEnding.join(", ")} — it&rsquo;s on the Coworks plan. Add a Club mailbox from January 1 if they keep one.
                              </dd>
                            </>
                          )}
                        </dl>
                        <p className="text-[13px] text-muted-foreground">
                          Nothing is charged before {compDate(moving.startsOn)}, and no email goes to them. You can undo it until then. Their Coworks plan stops renewing on its own — nothing to do in Coworks.
                        </p>
                      </>
                    )}
                    <div className="flex flex-wrap items-center gap-3">
                      {moving !== "loading" && moving.ok &&
                        (act ? (
                          <Button type="button" variant="ink" size="sm" onClick={move} disabled={pending}>
                            {pending ? "Moving…" : `Move — Club billing from ${compDate(moving.startsOn)}`}
                          </Button>
                        ) : (
                          <span className="text-[13px] text-muted-foreground">The move itself happens on the live site.</span>
                        ))}
                      <button type="button" onClick={() => setMoving(null)} className="text-sm text-muted-foreground underline underline-offset-2">
                        {moving !== "loading" && moving.ok ? "Not now" : "Close"}
                      </button>
                    </div>
                  </div>
                )}
                {!snap.club && snap.card && !starting && (
                  act ? (
                    <button type="button" className={ACTION} onClick={() => setStarting(true)} disabled={pending}>
                      Start Club billing…
                    </button>
                  ) : (
                    <span className="text-[13px] text-muted-foreground">Start Club billing · {LIVE_ONLY}</span>
                  )
                )}
                {starting && (
            <div className="flex flex-col gap-2 border border-border bg-bone p-3">
              <p className="text-[13px] text-muted-foreground">
                On {snap.card}. Nothing is charged before the start date{snap.otherPlans.length ? " — pick the day their Coworks plan ends, then end it in Coworks" : ""}.
              </p>
              <div role="radiogroup" aria-label="When billing starts" className="inline-flex self-start border border-border bg-bone-light">
                {(["now", "date"] as const).map((v, i) => (
                  <button
                    key={v}
                    type="button"
                    role="radio"
                    aria-checked={when === v}
                    onClick={() => setWhen(v)}
                    className={cn("h-8 px-3 text-[13px] font-medium", i > 0 && "border-l border-border", when === v ? "bg-graphite text-bone" : "text-muted-foreground hover:text-graphite")}
                  >
                    {v === "now" ? "Today" : "On a date"}
                  </button>
                ))}
              </div>
              {when === "date" && (
                <div className="grid grid-cols-[1fr_5rem_6rem] gap-2">
                  <Combobox name="start-month" label="Billing starts — month" options={MONTHS} value={date.month} onChange={(v) => setDate((d) => ({ ...d, month: v }))} searchable={false} />
                  <Combobox name="start-day" label="Billing starts — day" options={DAYS} value={date.day} onChange={(v) => setDate((d) => ({ ...d, day: v }))} searchable={false} />
                  <Combobox name="start-year" label="Billing starts — year" options={SOON_YEARS} value={date.year} onChange={(v) => setDate((d) => ({ ...d, year: v }))} searchable={false} />
                </div>
              )}
              <div className="flex items-center gap-3">
                <Button type="button" variant="ink" size="sm" onClick={start} disabled={pending}>
                  {pending ? "Starting…" : "Start billing"}
                </Button>
                <button type="button" onClick={() => setStarting(false)} className="text-sm text-muted-foreground underline underline-offset-2">
                  Cancel
                </button>
              </div>
            </div>
          )}
                {mailboxActions}
                {invoice}
                {snap.club && !snap.club.canceling && !cancelling && (
                  act ? (
                    <button
                      type="button"
                      onClick={() => {
                        setMsg(null);
                        setEndWhen("end_of_period");
                        setExit({ reason: null, note: "" });
                        setCancelling(true);
                      }}
                      className="self-start text-sm text-muted-foreground underline decoration-border underline-offset-2 hover:text-graphite hover:decoration-graphite"
                    >
                      Cancel Club membership…
                    </button>
                  ) : (
                    <span className="text-[13px] text-muted-foreground">Cancel Club membership · {LIVE_ONLY}</span>
                  )
                )}
                {cancelling && snap.club && (
            <div className="flex flex-col gap-3 border border-border bg-bone p-3">
              <div role="radiogroup" aria-label="When it ends" className="inline-flex self-start border border-border bg-bone-light">
                {(["end_of_period", "now"] as const).map((v, i) => (
                  <button
                    key={v}
                    type="button"
                    role="radio"
                    aria-checked={endWhen === v}
                    onClick={() => setEndWhen(v)}
                    className={cn("h-8 px-3 text-[13px] font-medium", i > 0 && "border-l border-border", endWhen === v ? "bg-graphite text-bone" : "text-muted-foreground hover:text-graphite")}
                  >
                    {v === "now" ? "Today" : "End of paid period"}
                  </button>
                ))}
              </div>
              <p className="text-[13px] text-muted-foreground">
                {endWhen === "now"
                  ? "Access ends now. No refund for the rest of the month. They're emailed that it has ended."
                  : `They keep access until ${snap.club.next ? compDate(snap.club.next) : "the period ends"} and aren't charged again. They're emailed, and can undo it until then.`}
                {snap.club.fromCoworks && " This ends their Coworks plan in Stripe, with anything else on it. Coworks' own screens may still list them, so remove them there too."}
              </p>
              <ExitSurvey value={exit} onChange={setExit} audience="staff" />
              <div className="flex items-center gap-3">
                <Button type="button" variant="ink" size="sm" disabled={pending} onClick={() => runCancel(() => cancelClubBilling(memberId, endWhen, exit))}>
                  {pending ? "Cancelling…" : endWhen === "now" ? "End membership today" : "Cancel at period end"}
                </Button>
                <button type="button" onClick={() => setCancelling(false)} className="text-sm text-muted-foreground underline underline-offset-2">
                  Keep it
                </button>
              </div>
            </div>
          )}

              </>
            ) : null,
          )}

          <Payments key={`pay-${memberId}-${historyVersion}`} memberId={memberId} />
        </>
      ) : (
        <>
          {/*
            NOT LINKED (Jesse, December 2026). No search box: the app looks in
            Geekdom's Stripe itself (stripeSuggestion — email in any case, then
            the name Coworks saves) and offers one likely match for Management
            to confirm. Nothing found isn't a task — the welcome flow has them
            add a card the first time they sign in.
          */}
          {box(
            <>
              <dt className={ROW_DT}>Stripe</dt>
              <dd className="text-graphite">
                No billing yet
                <span className="block text-[13px] text-muted-foreground">They add a card when they first sign in to the portal.</span>
              </dd>
              <dt className={ROW_DT}>Mailbox</dt>
              <dd className="text-graphite">{mailboxFact}</dd>
              {rows}
            </>,
            canAct ? (
              <>
                {mailboxActions}
                {invoice}
              </>
            ) : null,
          )}
          {suggestion && (
            <div className="flex flex-col gap-2 border border-dashed border-border px-4 py-3 text-sm">
              <span className="text-muted-foreground">Possible match in Geekdom&rsquo;s Stripe, by {suggestion.how}:</span>
              <span className="text-graphite">
                {suggestion.plan}
                {suggestion.card && <span className="text-muted-foreground"> · {suggestion.card}</span>}
              </span>
              {canAct ? (
                <span className="flex items-center gap-3">
                  <Button type="button" variant="outline" size="sm" className="shrink-0 whitespace-nowrap" disabled={pending} onClick={() => link(suggestion.customerId)}>
                    {pending ? "Linking…" : "This is them"}
                  </Button>
                  <a
                    href={`https://dashboard.stripe.com/customers/${suggestion.customerId}`}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="inline-flex items-center gap-1 text-[13px] text-graphite underline decoration-clay decoration-1 underline-offset-2"
                  >
                    Check in Stripe
                    <ExternalLink className="h-3 w-3" strokeWidth={1.7} aria-hidden="true" />
                  </a>
                </span>
              ) : (
                <span className="text-[13px] text-muted-foreground">Geekdom management confirms matches.</span>
              )}
            </div>
          )}
        </>
      )}
      {msg && (
        <p role={msg.ok ? "status" : "alert"} className={cn("text-[13px]", msg.ok ? "text-graphite" : "text-geekdom-red")}>
          {msg.text}
        </p>
      )}
    </RecordSection>
  );
}

/*
  A PORTAL EMAIL FROM THE SLIDE-OUT (lib/admin/member-email-actions.ts): a
  quiet link, one confirming line, then what happened — the Mailbox
  control's pattern. Every admin.
*/
function PortalEmail({ label, confirm, send, onSent }: { label: string; confirm: string; send: () => Promise<{ ok: boolean; message: string }>; onSent: () => void }) {
  const [asking, setAsking] = React.useState(false);
  const [msg, setMsg] = React.useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = React.useTransition();
  return (
    <span className="mt-1.5 flex flex-col gap-2">
      {!asking && !msg?.ok && (
        <button
          type="button"
          onClick={() => {
            setMsg(null);
            setAsking(true);
          }}
          className="self-start text-sm text-graphite underline decoration-clay decoration-1 underline-offset-2"
        >
          {label}…
        </button>
      )}
      {asking && (
        <span className="flex flex-col gap-2 border border-border bg-bone p-3">
          <span className="text-[13px] text-muted-foreground">{confirm}</span>
          <span className="flex items-center gap-3">
            <Button
              type="button"
              variant="ink"
              size="sm"
              disabled={pending}
              onClick={() =>
                startTransition(async () => {
                  const res = await send();
                  setMsg({ ok: res.ok, text: res.message });
                  setAsking(false);
                  if (res.ok) onSent();
                })
              }
            >
              {pending ? "Sending…" : "Send"}
            </Button>
            <button type="button" onClick={() => setAsking(false)} className="text-sm text-muted-foreground underline underline-offset-2">
              Cancel
            </button>
          </span>
        </span>
      )}
      {msg && (
        <span role={msg.ok ? "status" : "alert"} className={cn("text-[13px]", msg.ok ? "text-graphite" : "text-geekdom-red")}>
          {msg.text}
        </span>
      )}
    </span>
  );
}

/*
  THE RECORD, READ (Jesse, December 2026). Membership, Member and Staff only
  as facts; "Edit" turns all three into the form and brings the Save bar.
  What was just saved is said under the first heading.
*/
function MemberRecord({
  member: m,
  teams,
  perks,
  savedNote,
  onEdit,
}: {
  member: MemberRow;
  teams: { id: string; name: string; plan: "team" | "enterprise"; ownerId: string }[];
  perks: PerkTag[];
  savedNote: string | null;
  onEdit: () => void;
}) {
  const team = m.teamId ? teams.find((t) => t.id === m.teamId) : undefined;
  const edit = (
    <button type="button" onClick={onEdit} className="text-[13px] text-graphite underline decoration-clay decoration-1 underline-offset-2">
      Edit
    </button>
  );
  const DT = "text-muted-foreground";
  const grid = "grid grid-cols-[8.5rem_minmax(0,1fr)] gap-x-4 gap-y-2.5 text-sm";
  return (
    <>
      <RecordSection title="Membership" note={edit}>
        {savedNote && (
          <p role="status" className="-mt-1 text-[13px] text-graphite">
            {savedNote}
          </p>
        )}
        <dl className={grid}>
          <dt className={DT}>Plan</dt>
          <dd className="text-graphite">{planOf(m.plan).name}</dd>
          {m.teamId && (
            <>
              <dt className={DT}>Team</dt>
              <dd className="text-graphite">
                {team ? (
                  <Link href="/portal/admin/members/teams" className="underline decoration-clay decoration-1 underline-offset-2">
                    {team.name}
                  </Link>
                ) : (
                  m.company || "Their team"
                )}
                <span className="text-muted-foreground"> · {m.teamOwnerId ? "on the team" : "pays for it"}</span>
              </dd>
            </>
          )}
          {!m.teamId && m.company && (
            <>
              <dt className={DT}>Company</dt>
              <dd className="text-graphite">{m.company}</dd>
            </>
          )}
          <dt className={DT}>Status</dt>
          <dd>
            <MemberStatusLabel status={m.status} />
          </dd>
          <dt className={DT}>Member since</dt>
          <dd className="text-graphite">{longDate(m.joinedAt)}</dd>
        </dl>
      </RecordSection>

      <RecordSection title="Member" note={edit}>
        <dl className={grid}>
          <dt className={DT}>Name</dt>
          <dd className="text-graphite">{m.name}</dd>
          <dt className={DT}>Email</dt>
          <dd className="break-all text-graphite">{m.email}</dd>
        </dl>
      </RecordSection>

      <RecordSection title="Staff only" note={edit}>
        <dl className={grid}>
          <dt className={DT}>Tags</dt>
          <dd className={m.tags.length ? "text-graphite" : "text-muted-foreground"}>
            {m.tags.length ? m.tags.map((t) => perks.find((p) => p.name === t)?.label ?? t).join(", ") : "None"}
          </dd>
          <dt className={DT}>Notes</dt>
          <dd className={cn("whitespace-pre-line", m.notes ? "text-graphite" : "text-muted-foreground")}>{m.notes || "None"}</dd>
        </dl>
      </RecordSection>
    </>
  );
}

/*
  HISTORY — newest first, ten shown, the rest behind "Show all". Who did it
  when there's a who; a decision's note in a quieter line.
*/
const HISTORY_SHOWN = 10;

function MemberHistory({ history }: { history: HistoryEvent[] | undefined }) {
  const [all, setAll] = React.useState(false);
  const fmt = (iso: string) =>
    new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", month: "short", day: "numeric", year: "numeric" }).format(new Date(iso));
  return (
    <RecordSection title="History" note="Never shown to the member.">
      {history === undefined ? (
        <p className="text-sm text-muted-foreground">Reading their history…</p>
      ) : history.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing recorded yet.</p>
      ) : (
        <>
          <ol className="flex flex-col text-sm">
            {(all ? history : history.slice(0, HISTORY_SHOWN)).map((h, i) => (
              <li key={i} className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-x-4 border-b border-border py-2 last:border-b-0">
                <span className="tabular-nums text-muted-foreground">{fmt(h.at)}</span>
                <span className="min-w-0">
                  <span className="text-graphite">{h.what}</span>
                  {h.who && <span className="text-muted-foreground"> · {h.who}</span>}
                  {h.note && <span className="mt-0.5 block text-[13px] text-muted-foreground">{h.note}</span>}
                </span>
              </li>
            ))}
          </ol>
          {history.length > HISTORY_SHOWN && (
            <button type="button" onClick={() => setAll((v) => !v)} className="self-start text-sm text-graphite underline decoration-clay decoration-1 underline-offset-4">
              {all ? "Show fewer" : `Show all ${history.length}`}
            </button>
          )}
        </>
      )}
    </RecordSection>
  );
}
