import { approvedInAirtable } from "@/lib/application-research";
import { after } from "next/server";
import { refreshIfStale } from "@/lib/stripe/refresh";
import { exitReasonLabel } from "@/lib/membership-exit";
import { compRunning } from "@/lib/perks";
import Link from "next/link";
import { Suspense } from "react";
import { requireAdmin } from "@/lib/auth/session";
import { can } from "@/lib/auth/roles";
import { dollars, getClubMoney } from "@/lib/stripe/money";
import { ArrowRight, Check, Plus } from "lucide-react";
import { termsCurrent } from "@/lib/terms";
import { currentTermsVersion } from "@/lib/terms-server";
import { bookingsForDay } from "@/lib/rooms/rooms";
import { centralDay } from "@/lib/rooms/rules";
import { isOpenLead } from "@/lib/leads";
import { coworksDeadlineLabel, daysToCoworksDeadline } from "@/lib/transition";
import { listApplications, listMembers } from "@/lib/admin/queries";
import { loginStates } from "@/lib/admin/member-logins";
import { listEvents } from "@/lib/content/events";
import { listNotes } from "@/lib/field-notes/notes";
import { listActivity } from "@/lib/admin/activity";
import { listInquiries } from "@/lib/admin/inquiries";
import { ActivityList } from "@/components/admin/activity-list";
import { NewNoteButton } from "@/components/admin/field-notes/new-note-button";
import { eventTimeLabel } from "@/lib/content/dates";
import { PageHeader, AdminSection } from "@/components/admin/page-header";
import { Tile } from "@/components/portal/tile";
import { ARROW, FIGURE, LINK_ARROW } from "@/components/site/section";
import { buttonClass } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ADMIN_LABEL, Status, tableDate, type StatusKind } from "@/components/admin/admin-ui";

export const metadata = { title: "Overview" };
// Room for the background billing refresh (lib/stripe/refresh.ts), which runs after the page is sent.
export const maxDuration = 120;

/*
  THE ADMIN OVERVIEW — Linear's inbox and Vercel's project home, for
  Geekdom: what's waiting on staff first, then three numbers that move,
  then the site and the people.

    ┌ Overview                    [Add a member] [Add an event] [New Field Note] ┐
    ├─ Needs attention ─────────────────────────────────────────────────────────┤
    │ ■ 3 applicants waiting longer than two weeks              Review →         │
    │ ■ 13 in research · oldest 34 days                                          │
    │ ■ 2 approved, waiting on payment …   (only rows with something in them)    │
    ├──────────────┬──────────────────┬──────────────────────────────────────────┤
    │ Members      │ Applications 30d │ Signed in to the portal                  │
    ├──────────────┼──────────────────┼──────────────────────────────────────────┤
    │ Monthly rev. │ Collected 30d    │ Past due      (Management only, Stripe)  │
    ├──────────────┴─────────┬────────┴──────────────────────────────────────────┤
    │ Next on the homepage   │ Recent activity                                   │
    │ Recently joined        │ Field Notes                                       │
    └────────────────────────┴───────────────────────────────────────────────────┘

  NEEDS ATTENTION is the point of the page: every row is a count of work
  with a link to do it, and a row with nothing in it isn't shown. The
  two-week row holds Geekdom to /apply's own promise ("We respond within
  two weeks"). Red only for a real problem (that, and past due).

  THE NUMBERS are the ones that change week to week and say whether things
  are working — growth, demand, and whether members use the portal (the
  launch question). Former members and "never signed in" moved into those.

  THE MONEY ROW (MANAGEMENT ONLY — members.money; Jesse, November 2026) is
  Stripe's, not the members docs': Club revenue a month, what came in over
  30 days, and what's past due (lib/stripe/money.ts). It streams in under
  Suspense so a slow Stripe never holds the page, and says "sandbox" when
  the keys are test keys — staging and localhost are, until launch.
*/

const DAY = 86_400_000;
const PROMISE_DAYS = 14;

export default async function AdminOverview() {
  // On a view-only copy, keep members' billing copies current (at most daily, in the background).
  after(refreshIfStale);
  const user = await requireAdmin();
  const [members, logins, events, notes, activity, applications, inquiries] = await Promise.all([
    listMembers(),
    loginStates().catch(() => new Map()),
    listEvents().catch(() => []),
    listNotes().catch(() => []),
    listActivity(4).catch(() => []),
    listApplications({ limit: 2000 }).catch(() => []),
    listInquiries().catch(() => []),
  ]);
  // Rooms today, for whoever's at the front desk (lib/rooms). Not fatal if it fails.
  const roomsToday = await bookingsForDay(centralDay(new Date())).catch(() => []);
  const termsVersion = await currentTermsVersion();

  // Server time, once.
  const now = new Date().getTime();
  const daysSince = (iso: string | null | undefined) => (iso ? Math.floor((now - Date.parse(iso)) / DAY) : 0);
  const within = (iso: string | null | undefined, from: number, to = 0) => {
    if (!iso) return false;
    const t = Date.parse(iso);
    return t > now - from * DAY && t <= now - to * DAY;
  };

  // ── Members ──
  const CURRENT = ["active", "trialing", "past_due"];
  const current = members.filter((m) => CURRENT.includes(m.status));
  const former = members.length - current.length;
  const pastDue = current.filter((m) => m.status === "past_due").length;
  // Complimentary periods (perk tags, lib/perks.ts) ending in the next 30 days — the member's been reminded; staff may want to follow up.
  const compEnding = current.filter((m) => m.comp?.until && compRunning(m.comp, now) && Date.parse(m.comp.until) - now < 30 * 86_400_000).length;
  const joined30 = current.filter((m) => within(m.joinedAt, 30)).length;
  const signedIn = current.filter((m) => logins.get(m.email.toLowerCase())?.state === "active").length;
  const invited = current.filter((m) => m.portalInvitedAt).length;
  const recent = current.slice(0, 5); // listMembers is newest-joined first
  // PORTAL LAUNCH — are we ready, and how is it going? Five steps, each "n of current".
  const launch = [
    { label: "Invited", n: invited, href: "/portal/admin/members/invitations" },
    { label: "Signed in", n: signedIn, href: "/portal/admin/members?view=never" },
    { label: "Agreed to the terms", n: current.filter((m) => termsCurrent(m.terms, termsVersion)).length, href: "/portal/admin/members" },
    { label: "Finished the welcome", n: current.filter((m) => m.onboarding.welcomedAt).length, href: "/portal/admin/members" },
    // Billing in hand: linked to Stripe, complimentary, or on someone's team (the owner pays).
    { label: "Billing in hand", n: current.filter((m) => m.stripeCustomerId || compRunning(m.comp, now) || m.teamOwnerId).length, href: "/portal/admin/members" },
  ];

  // WHY MEMBERS LEAVE (lib/membership-exit.ts) — the exit survey and staff's
  // reasons, last 90 days: the answers were saved on each member, and
  // nowhere added them up (Jesse, November 2026).
  const since90 = new Date().getTime() - 90 * 86_400_000;
  const exits = members.filter((m) => m.cancellation && Date.parse(m.cancellation.at) >= since90);
  const leaving = exits.filter((m) => CURRENT.includes(m.status)).length;
  const left = exits.length - leaving;
  const reasonCounts = [...exits.reduce((acc, m) => {
    const k = exitReasonLabel(m.cancellation!.reason) ?? "No reason given";
    return acc.set(k, (acc.get(k) ?? 0) + 1);
  }, new Map<string, number>())].sort((a, b) => b[1] - a[1]);
  const exitNotes = exits
    .filter((m) => m.cancellation!.note)
    .sort((a, b) => b.cancellation!.at.localeCompare(a.cancellation!.at))
    .slice(0, 3);

  // ── Reviews ──
  const initial = applications.filter((a) => a.status === "initial_review");
  const team = applications.filter((a) => a.status === "team_review");
  const open = [...initial, ...team];
  // /apply's two-week promise — only to people who applied through /apply (Airtable imports never got it).
  const overdue = open.filter((a) => a.source === "apply" && daysSince(a.createdAt) > PROMISE_DAYS).length;
  const oldest = (list: typeof applications) => Math.max(0, ...list.map((a) => daysSince(a.createdAt)));
  const unpaidList = applications.filter((a) => a.status === "approved" && a.plan !== "enterprise" && !a.paidAt && !a.comp && !approvedInAirtable(a.decisions));
  const unpaid = unpaidList.length;
  const unpaidOldest = Math.max(0, ...unpaidList.map((a) => daysSince(a.reviewedAt ?? a.invitedAt ?? a.createdAt)));
  const unpaidReminded = unpaidList.filter((a) => a.paymentRemindedAt).length;
  const apps30 = applications.filter((a) => a.source === "apply" && within(a.createdAt, 30)).length;
  const appsPrev30 = applications.filter((a) => a.source === "apply" && within(a.createdAt, 60, 30)).length;
  const newRequests = {
    event: inquiries.filter((i) => i.kind === "event" && i.status === "new").length,
    partner: inquiries.filter((i) => i.kind === "partner" && i.status === "new").length,
    team: inquiries.filter((i) => i.kind === "team" && i.status === "new").length,
  };

  // LEADS (lib/leads.ts): a next step due today or earlier, on anything still open.
  const today = centralDay(new Date(now));
  const leadsDue = inquiries.filter((i) => i.kind === "team" && isOpenLead(i.status) && i.lead?.nextStep && i.lead.nextStep <= today).length;

  // ── Site ──
  const upcoming = events.filter((e) => Date.parse(e.endsAt) > now).slice(0, 5);
  const waitingNotes = notes.filter((n) => n.status === "published" && n.changed);

  const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
  // CLUB BILLING ENDED in Stripe (lib/stripe/refresh.ts): a person decides whether they're leaving.
  const billingEnded = current.filter((m) => m.billingEnded).length;
  // MINE: the research this admin has picked up (lib/admin/actions.ts pickUpResearch).
  const mine = initial.filter((a) => a.researcher?.email === user.email);
  const attention: { kind: StatusKind; text: string; detail?: string; href: string; cta: string }[] = [
    mine.length > 0 && {
      kind: "todo" as const,
      text: `You have ${plural(mine.length, "application")} picked up`,
      detail: `in research${mine.some((a) => !a.research) ? ` · ${mine.filter((a) => !a.research).length} not started` : ""}`,
      href: "/portal/admin/applications?status=initial_review&mine=1",
      cta: "Yours",
    },
    overdue > 0 && {
      kind: "danger" as const,
      text: `${plural(overdue, "applicant")} waiting longer than two weeks`,
      detail: "/apply promises a reply within two weeks",
      href: "/portal/admin/applications?status=initial_review&sort=submitted&dir=asc",
      cta: "Oldest first",
    },
    initial.length > 0 && {
      kind: "todo" as const,
      text: `${initial.length} in research`,
      detail: `oldest ${plural(oldest(initial), "day")}`,
      href: "/portal/admin/applications?status=initial_review",
      cta: "Review",
    },
    team.length > 0 && {
      kind: "progress" as const,
      text: `${team.length} ready for the team`,
      detail: `oldest ${plural(oldest(team), "day")}`,
      href: "/portal/admin/applications?status=team_review",
      cta: "Review",
    },
    unpaid > 0 && {
      kind: "progress" as const,
      text: `${plural(unpaid, "approved applicant")} haven't paid yet`,
      detail: `oldest ${plural(unpaidOldest, "day")} since approval${unpaidReminded ? ` · ${unpaidReminded} reminded` : " · reminded automatically after a week"}`,
      href: "/portal/admin/applications?status=approved",
      cta: "See them",
    },
    billingEnded > 0 && {
      kind: "todo" as const,
      text: billingEnded === 1 ? "1 member's Club billing ended in Coworks" : `${billingEnded} members' Club billing ended in Coworks`,
      detail: "still active here — confirm whether they're leaving",
      href: "/portal/admin/members?view=billing_ended",
      cta: "See them",
    },
    newRequests.team > 0 && {
      kind: "todo" as const,
      text: plural(newRequests.team, "new Team & Enterprise inquiry", "new Team & Enterprise inquiries"),
      detail: "they were told 2 business days",
      href: "/portal/admin/requests?kind=team&status=new",
      cta: "Open",
    },
    leadsDue > 0 && {
      kind: "todo" as const,
      text: `${plural(leadsDue, "Team & Enterprise lead")} ${leadsDue === 1 ? "has" : "have"} a next step due`,
      href: "/portal/admin/requests?kind=team&status=open",
      cta: "See them",
    },
    newRequests.event > 0 && {
      kind: "todo" as const,
      text: plural(newRequests.event, "new event request"),
      href: "/portal/admin/requests?kind=event&status=new",
      cta: "Review",
    },
    newRequests.partner > 0 && {
      kind: "todo" as const,
      text: plural(newRequests.partner, "new Studio partner request"),
      href: "/portal/admin/requests?kind=partner&status=new",
      cta: "Review",
    },
    pastDue > 0 && {
      kind: "danger" as const,
      text: `${plural(pastDue, "member")} past due`,
      detail: "card declined — they keep access",
      href: "/portal/admin/members",
      cta: "Members",
    },
    compEnding > 0 && {
      kind: "todo" as const,
      text: `${plural(compEnding, "complimentary membership")} ${compEnding === 1 ? "ends" : "end"} in the next 30 days`,
      detail: "they've been emailed a reminder",
      href: "/portal/admin/members?view=comp",
      cta: "Members",
    },
    upcoming.length === 0 && {
      kind: "todo" as const,
      text: "Nothing upcoming on the homepage",
      detail: "“This month in the Club” shows only the calendar link",
      href: "/portal/admin/events?add=1",
      cta: "Add an event",
    },
    waitingNotes.length > 0 && {
      kind: "progress" as const,
      text: `${plural(waitingNotes.length, "Field Note")} with unpublished changes`,
      href: "/portal/admin/field-notes",
      cta: "Field Notes",
    },
  ].filter((r): r is Exclude<typeof r, false> => Boolean(r));

  const trend = apps30 - appsPrev30;

  return (
    <>
      <PageHeader
        title="Overview"
        description="What's waiting on you, and how the Club is doing."
        actions={
          <>
            <Link href="/portal/admin/members?add=1" className={buttonClass("ink", "sm")}>
              <Plus className="h-3.5 w-3.5" strokeWidth={1.8} />
              Add a member
            </Link>
            <Link href="/portal/admin/events?add=1" className={buttonClass("outline", "sm", "border-border bg-bone-light")}>
              <Plus className="h-3.5 w-3.5" strokeWidth={1.8} />
              Add an event
            </Link>
            <NewNoteButton variant="outline" size="sm" className="border-border bg-bone-light" />
          </>
        }
      />

      <AdminSection>
        {/*
          ONE SCREEN, MOSTLY (Jesse, December 2026: "too busy and really long").
          One inbox — the Coworks move joins Needs attention instead of its own
          panel; one row of numbers; Portal launch; then four short lists, four
          items each, every one with its "All" link. Field Notes left the page
          (unpublished changes are a Needs attention row), and "Why members
          leave" appears only once someone has.
        */}
        <section aria-labelledby="attention" className="border border-border bg-bone-light">
          <h2 id="attention" className={cn(ADMIN_LABEL, "border-b border-border px-5 py-3 text-muted-foreground")}>
            Needs attention
          </h2>
          <ul>
            {attention.map((r) => (
              <AttentionRow key={r.text} {...r} />
            ))}
            {/* The move from Coworks — Stripe's figures, streamed in as two more rows. */}
            <Suspense fallback={null}>
              <CoworksRows linked={current.filter((m) => m.stripeCustomerId).map((m) => m.stripeCustomerId as string)} money={can(user.role, "members.money")} />
            </Suspense>
          </ul>
          {attention.length === 0 && (
            <p className="flex items-center gap-2 border-t border-border px-5 py-3 text-sm text-graphite first:border-t-0">
              <Check aria-hidden="true" className="h-4 w-4 text-muted-foreground" strokeWidth={1.8} />
              Nothing else waiting on you.
            </p>
          )}
        </section>

        {/* ── The numbers: two for everyone, two more for Management ── */}
        <div className={cn("mt-4 grid gap-4 sm:grid-cols-2", can(user.role, "members.money") && "lg:grid-cols-4")}>
          <Stat
            label="Current members"
            value={current.length}
            href="/portal/admin/members"
            note={[joined30 > 0 ? `+${joined30} in 30 days` : "None joined in 30 days", former > 0 && `${former} former`].filter(Boolean).join(" · ")}
          />
          <Stat
            label="Applications, 30 days"
            value={apps30}
            href="/portal/admin/applications?status=all"
            note={appsPrev30 || apps30 ? `${trend === 0 ? "Same as" : `${trend > 0 ? "+" : "−"}${Math.abs(trend)} on`} the 30 before` : "Through /apply"}
          />
          {can(user.role, "members.money") && (
            <Suspense fallback={<MoneyNote text="Reading Stripe…" />}>
              <MoneyStats />
            </Suspense>
          )}
        </div>

        {/* ── Portal launch: the steps every member takes, counted ── */}
        <section aria-labelledby="launch" className="mt-4 border border-border bg-bone-light">
          <h2 id="launch" className={cn(ADMIN_LABEL, "flex items-baseline justify-between gap-4 border-b border-border px-5 py-3 text-muted-foreground")}>
            <span>Portal launch</span>
            <span className="text-[13px] font-normal">of {current.length} current members</span>
          </h2>
          <ul className="grid grid-cols-2 sm:grid-cols-5">
            {launch.map((step, i) => {
              const pct = current.length ? Math.round((step.n / current.length) * 100) : 0;
              return (
                <li key={step.label} className={cn("border-border", i > 0 && "sm:border-l", i % 2 === 1 && "border-l sm:border-l", i >= 2 && "border-t sm:border-t-0")}>
                  <Link href={step.href} className="block px-5 py-3 hover:bg-bone">
                    <span className="block text-[13px] text-muted-foreground">{step.label}</span>
                    <span className="mt-0.5 block text-xl tabular-nums text-graphite">{step.n}</span>
                    <span aria-hidden="true" className="mt-2 block h-1 bg-border">
                      <span className="block h-1 bg-graphite" style={{ width: `${pct}%` }} />
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>

        {/* ── Four short lists ── */}
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <Tile plainLabel label="Next on the homepage" action={<AllLink href="/portal/admin/events">Events</AllLink>}>
            {upcoming.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nothing upcoming.</p>
            ) : (
              <ShortList
                rows={upcoming.slice(0, 4).map((ev) => ({ key: ev.id, when: `${ev.dateLabel} · ${eventTimeLabel(ev.startsAt)}`, what: ev.title, muted: false }))}
              />
            )}
          </Tile>

          <Tile plainLabel label={`Rooms today${roomsToday.length ? ` · ${roomsToday.length}` : ""}`} action={<AllLink href="/portal/admin/rooms">Rooms</AllLink>}>
            {roomsToday.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nothing booked today.</p>
            ) : (
              <ShortList
                rows={roomsToday.slice(0, 4).map((b) => {
                  const t = (iso: string) => new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", hour: "numeric", minute: "2-digit" }).format(new Date(iso));
                  const live = Date.parse(b.start) <= now && Date.parse(b.end) > now;
                  const who = b.kind === "block" ? (b.heldFor?.name ?? "Held by staff") : (b.memberName ?? "A member");
                  return { key: b.id, when: `${t(b.start)} – ${t(b.end)}`, what: `${b.roomName} · ${who}${live ? " · in use" : ""}`, muted: Date.parse(b.end) <= now };
                })}
              />
            )}
          </Tile>

          {/* Who changed what — four, one line each; the full history is a click away. */}
          <Tile plainLabel label="Recent activity" action={<AllLink href="/portal/admin/activity">All activity</AllLink>}>
            <ActivityList entries={activity.slice(0, 4)} compact />
          </Tile>

          <Tile plainLabel label="Recently joined" action={<AllLink href="/portal/admin/members">All members</AllLink>}>
            {recent.length === 0 ? (
              <p className="text-sm text-muted-foreground">No members yet.</p>
            ) : (
              <ShortList
                rows={recent.slice(0, 4).map((m) => ({
                  key: m.id,
                  when: tableDate(m.joinedAt),
                  what: `${m.name}${logins.get(m.email.toLowerCase())?.state === "active" ? " · signed in" : ""}`,
                  muted: false,
                }))}
              />
            )}
          </Tile>
        </div>

        {/* ── Why members leave — only once someone has ── */}
        {exits.length > 0 && (
          <div className="mt-4">
          {/* ── Why members leave — the exit survey, added up ── */}
          <Tile
            plainLabel
            label="Why members leave · last 90 days"
            action={
              <Link href="/portal/admin/members" className={cn("text-sm", LINK_ARROW)}>
                Members
                <ArrowRight aria-hidden="true" className={ARROW.internal} />
              </Link>
            }
          >
            {exits.length === 0 ? (
              <p className="text-sm text-muted-foreground">No one has left or cancelled. When they do, their reasons show here — from the exit survey, or from whoever ended it.</p>
            ) : (
              <div className="grid gap-6 md:grid-cols-2">
                <div>
                  <p className="text-sm text-graphite">
                    {left > 0 && `${left} left`}
                    {left > 0 && leaving > 0 && " · "}
                    {leaving > 0 && `${leaving} leaving at the end of their paid month`}
                  </p>
                  <ul className="mt-3">
                    {reasonCounts.map(([reason, n]) => (
                      <li key={reason} className="flex items-center gap-3 border-t border-border py-2 text-sm first:border-t-0">
                        <span className="min-w-0 flex-1 truncate text-graphite">{reason}</span>
                        {/* A plain bar in Graphite — the share, at a glance; the number says it exactly. */}
                        <span aria-hidden="true" className="h-1.5 w-24 shrink-0 bg-border">
                          <span className="block h-full bg-graphite" style={{ width: `${Math.round((n / exits.length) * 100)}%` }} />
                        </span>
                        <span className="w-6 shrink-0 text-right tabular-nums text-graphite">{n}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div>
                  <p className={cn(ADMIN_LABEL, "text-muted-foreground")}>In their words</p>
                  {exitNotes.length === 0 ? (
                    <p className="mt-2 text-sm text-muted-foreground">No notes left yet.</p>
                  ) : (
                    <ul className="mt-2">
                      {exitNotes.map((m) => (
                        <li key={m.id} className="border-t border-border py-2.5 text-sm first:border-t-0">
                          <p className="line-clamp-3 text-graphite">&ldquo;{m.cancellation!.note}&rdquo;</p>
                          <p className="mt-1 text-[13px] text-muted-foreground">
                            {m.name} · {tableDate(m.cancellation!.at)}
                            {m.cancellation!.by !== "member" ? ` · noted by ${m.cancellation!.by}` : ""}
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            )}
          </Tile>
          </div>
        )}
      </AdminSection>
    </>
  );
}

/** Management's two money figures, as cells in the numbers row, with one line under the row. */
async function MoneyStats() {
  const money = await getClubMoney().catch(() => undefined);
  if (money === undefined) return <MoneyNote text="Couldn't reach Stripe for the money figures just now." />;
  if (money === null) return <MoneyNote text="Stripe isn't connected on this copy of the site." />;
  const m = money;
  const recurringNote = [`${m.paying} paying`, m.canceling > 0 && `${m.canceling} cancelling`, m.paused > 0 && `${m.paused} complimentary`, m.startingLater > 0 && `${m.startingLater} starting later`]
    .filter(Boolean)
    .join(" · ");
  return (
    <>
      <Stat label={m.sandbox ? "Club revenue / month · sandbox" : "Club revenue / month"} value={dollars(m.recurringCents)} href="/portal/admin/members" note={recurringNote} />
      <Stat
        label="Collected, 30 days"
        value={dollars(m.collectedCents)}
        href="/portal/admin/members"
        note={!m.sandbox && m.coworksCents > 0 ? `Coworks still bills ${dollars(m.coworksCents)}/mo` : m.payments === 0 ? "No Club payments" : `${m.payments} ${m.payments === 1 ? "payment" : "payments"}`}
      />
    </>
  );
}

/** One Needs attention row — a status, a count, a detail, and where to do it. */
function AttentionRow({ kind, text, detail, href, cta }: { kind: StatusKind; text: string; detail?: string; href?: string; cta?: string }) {
  return (
    <li className={cn("relative flex min-h-11 items-center gap-4 border-t border-border px-5 py-2 first:border-t-0", href && "hover:bg-bone")}>
      <span className="min-w-0 flex-1 sm:flex sm:items-baseline sm:gap-3">
        {href ? (
          <Link
            href={href}
            className="after:absolute after:inset-0 after:content-[''] focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-clay"
          >
            <Status kind={kind} className="font-medium">
              {text}
            </Status>
          </Link>
        ) : (
          <Status kind={kind} className="font-medium">
            {text}
          </Status>
        )}
        {detail && <span className="block truncate pl-4 text-[13px] text-muted-foreground sm:pl-0">{detail}</span>}
      </span>
      {/* LINK_ARROW FIRST: after it, its inline-flex beat "hidden" in cn() and the link showed on phones. */}
      {href && cta && (
        <span className={cn(LINK_ARROW, "hidden shrink-0 text-sm sm:inline-flex")}>
          {cta}
          <ArrowRight aria-hidden="true" className={ARROW.internal} />
        </span>
      )}
    </li>
  );
}

function AllLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className={cn("text-sm", LINK_ARROW)}>
      {children}
      <ArrowRight aria-hidden="true" className={ARROW.internal} />
    </Link>
  );
}

/** Four one-line rows: when on the left, what on the right, truncated. */
function ShortList({ rows }: { rows: { key: string; when: string; what: string; muted: boolean }[] }) {
  return (
    <ul>
      {rows.map((r) => (
        <li key={r.key} className={cn("grid grid-cols-[8.5rem_minmax(0,1fr)] gap-3 border-t border-border py-2 first:border-t-0 first:pt-0 text-sm", r.muted && "opacity-60")}>
          <span className="truncate text-[13px] tabular-nums text-muted-foreground">{r.when}</span>
          <span className="truncate text-graphite">{r.what}</span>
        </li>
      ))}
    </ul>
  );
}

/*
  THE MOVE FROM COWORKS (Jesse, December 2026 — "the biggest job between now
  and February" was invisible here). From the same cached Stripe read as the
  money row: Club members still paying a Coworks plan (linked, so staff can
  move them — Members → "On a Coworks plan"), people paying Coworks who
  aren't in the Club yet, and the days to the deadline (lib/transition.ts).
  Counts for every admin; the dollars are Management's (members.money).
  Nothing on the sandbox, where there's no Coworks billing to see.
*/
async function CoworksRows({ linked, money }: { linked: string[]; money: boolean }) {
  const m = await getClubMoney().catch(() => null);
  if (!m || m.sandbox || m.coworksCustomerIds.length === 0) return null;
  const coworks = new Set(m.coworksCustomerIds);
  const linkedSet = new Set(linked);
  const membersOnCoworks = linked.filter((id) => coworks.has(id)).length;
  const notInClub = m.coworksCustomerIds.filter((id) => !linkedSet.has(id)).length;
  const days = daysToCoworksDeadline();
  const deadline = days > 0 ? `move by ${coworksDeadlineLabel()} · ${days} ${days === 1 ? "day" : "days"} left` : `${coworksDeadlineLabel()} has passed`;
  return (
    <>
      {membersOnCoworks > 0 && (
        <AttentionRow kind="todo" text={`${membersOnCoworks} ${membersOnCoworks === 1 ? "member is" : "members are"} still on a Coworks plan`} detail={deadline} href="/portal/admin/coworks" cta="Move them" />
      )}
      {notInClub > 0 && (
        <AttentionRow
          kind="closed"
          text={`${notInClub} ${notInClub === 1 ? "person pays" : "people pay"} Coworks and ${notInClub === 1 ? "isn't" : "aren't"} in the Club`}
          detail={money ? `${dollars(m.coworksCents)}/month still billed through Coworks` : "they apply to move over"}
        />
      )}
    </>
  );
}

function MoneyNote({ text }: { text: string }) {
  return <p className="mt-4 border border-dashed border-border px-4 py-3 text-sm text-muted-foreground">{text}</p>;
}

function Stat({
  label,
  value,
  href,
  note,
  meter,
  alert,
}: {
  label: string;
  value: number | string;
  href: string;
  note?: string;
  /** 0–100: a thin bar under the figure (portal sign-ins). */
  meter?: number;
  /** A real problem (past due): a red square by the label — the admin's Status marker. */
  alert?: boolean;
}) {
  return (
    <Link
      href={href}
      className="group block border border-border bg-bone-light p-5 transition-colors hover:border-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-clay focus-visible:ring-offset-2 focus-visible:ring-offset-bone"
    >
      <p className={cn(ADMIN_LABEL, "flex items-center gap-2 text-muted-foreground")}>
        {alert && <span aria-hidden="true" className="h-2 w-2 shrink-0 bg-geekdom-red" />}
        {label}
      </p>
      <p className={cn(FIGURE.md, "mt-2 text-graphite")}>{value}</p>
      {meter !== undefined && (
        <div aria-hidden="true" className="mt-3 h-1 bg-border">
          <div className="h-full bg-graphite" style={{ width: `${Math.min(100, Math.max(0, meter))}%` }} />
        </div>
      )}
      {note && <p className="mt-2 text-[13px] text-muted-foreground">{note}</p>}
    </Link>
  );
}
