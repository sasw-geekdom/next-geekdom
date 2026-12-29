import { listInquiries, type Inquiry } from "@/lib/admin/inquiries";
import { eventHolds, type Booking } from "@/lib/rooms/rooms";
import { centralDay, dayLabel } from "@/lib/rooms/rules";
import { TableSearch } from "@/components/admin/table-search";
import { INQUIRY_COPY, INQUIRY_STATUS_LABELS, REQUEST_PATHS, requestHref, statusesOf, type InquiryKind } from "@/lib/inquiries";
import { isOpenLead, TIER_LABELS } from "@/lib/leads";
import { orderInquiries, parseInquiryQueue, type InquiryQueue } from "@/lib/admin/review-queue";
import { requireAdmin } from "@/lib/auth/session";
import { cn } from "@/lib/utils";
import { PageHeader, AdminSection } from "@/components/admin/page-header";
import { InquiryStatusLabel, RowLink, Status, Table, Tabs, Td, Th, Tr, tableDate } from "@/components/admin/admin-ui";

/** Where each kind comes from: the page's description, and its empty state. */
const FROM: Record<InquiryKind, string> = {
  event: "Companies asking to host an event, from the Club page",
  partner: "Companies that want to work with the Studio, from the Studio page",
  team: "Companies that picked “Team or Enterprise” on Apply",
};

/*
  ONE KIND OF REQUEST'S LIST — Event requests, Studio partners, and Team &
  Enterprise each have their own page (Jesse, December 29, 2026) and share
  this one. Tabs by status with counts, search beside them, one read
  filtered here (no composite index).

  Events and partners get one review step and open on what's New. An EVENT's
  columns are what decides it: when, how many, and the room. "When" is the
  person's own words ("a Thursday in March"), so it can't be sorted.

  Team & Enterprise are LEADS (lib/leads.ts): that list opens on everything
  still being worked, in to-do order, with the owner, tier and next step.
*/
export async function RequestList({ kind, params }: { kind: InquiryKind; params: Record<string, string | string[] | undefined> }) {
  await requireAdmin();
  const { status } = parseInquiryQueue(params, kind);
  const leads = kind === "team";
  const events = kind === "event";
  const q = (typeof params.q === "string" ? params.q : "").trim();
  const now = new Date().getTime();

  const [everything, holds] = await Promise.all([
    listInquiries().catch(() => []),
    events ? eventHolds().catch(() => new Map<string, Booking[]>()) : new Map<string, Booking[]>(),
  ]);
  const needle = q.toLowerCase();
  const ofKind = everything.filter((i) => i.kind === kind);
  const all = needle ? ofKind.filter((i) => [i.company, i.name, i.email].some((v) => v?.toLowerCase().includes(needle))) : ofKind;
  const shown = orderInquiries(all, { kind, status });
  const newCount = ofKind.filter((i) => i.status === "new").length;

  const withQ = (path: string) => (q ? `${path}&q=${encodeURIComponent(q)}` : path);
  const today = centralDay(new Date(now));
  const href = (st: InquiryQueue["status"]) => withQ(`${REQUEST_PATHS[kind]}?status=${st}`);
  // Not on a single-status tab, where every row would say the same thing.
  const showStatus = status === "all" || status === "open";
  const waitingTab = status === "new";
  // A room follows a yes, so on New it would be a column of dashes (unless one was held early).
  const showRoom = events && (!waitingTab || shown.some((i) => holds.has(i.id)));

  return (
    <>
      <PageHeader title={INQUIRY_COPY[kind].label} description={`${newCount} new · ${FROM[kind]}`} />
      <AdminSection>
        {/* A lead has nine views, so its search gets a row of its own. */}
        <div className={cn("flex flex-col-reverse gap-3", !leads && "md:flex-row md:items-end md:justify-between")}>
          <Tabs
            label="Filter by status"
            className="min-w-0 flex-1"
            items={[...(leads ? ["open" as const] : []), ...statusesOf(kind), "all" as const].map((s) => ({
              href: href(s),
              label: s === "all" ? "All" : s === "open" ? "Open" : INQUIRY_STATUS_LABELS[s],
              count: s === "all" ? all.length : all.filter((i) => (s === "open" ? isOpenLead(i.status) : i.status === s)).length,
              active: status === s,
            }))}
          />
          <TableSearch placeholder="Search company, name, email…" className={cn("w-full md:w-72", !leads && "md:mb-2")} />
        </div>

        {shown.length === 0 ? (
          <p className="mt-6 border border-dashed border-border bg-bone-light px-6 py-16 text-center text-sm text-muted-foreground">
            {q
              ? `No ${INQUIRY_COPY[kind].label.toLowerCase()} match “${q}”.`
              : status === "new" || status === "open"
                ? `Nothing ${status}. ${FROM[kind]}, land here.`
                : "Nothing here."}
          </p>
        ) : (
          <>
            {q && (
              <p className="mt-4 text-[13px] text-muted-foreground">
                {shown.length} {shown.length === 1 ? "match" : "matches"} for “{q}”
              </p>
            )}
            <Table className={q ? "mt-2" : "mt-6"}>
              <thead>
                <tr>
                  <Th>Requester</Th>
                  {leads ? (
                    <>
                      <Th className="hidden w-28 lg:table-cell">Tier</Th>
                      <Th className="hidden w-36 sm:table-cell">Owner</Th>
                      <Th className="hidden w-32 md:table-cell">Next step</Th>
                    </>
                  ) : events ? (
                    <>
                      <Th className={cn("hidden md:table-cell", showRoom ? "w-56 xl:w-64" : "w-64 xl:w-96")}>When</Th>
                      <Th className="hidden w-32 lg:table-cell">People</Th>
                      {showRoom && <Th className="hidden w-48 sm:table-cell">Room</Th>}
                    </>
                  ) : (
                    <Th className="hidden w-64 sm:table-cell">Progress</Th>
                  )}
                  {showStatus && <Th className="hidden w-32 md:table-cell">Status</Th>}
                  <Th className="w-28" align="right">
                    {waitingTab ? "Waiting" : "Received"}
                  </Th>
                </tr>
              </thead>
              <tbody>
                {shown.map((i) => {
                  const days = Math.floor((now - Date.parse(i.createdAt)) / 86_400_000);
                  const asked = i.lead ? [i.lead.companySize && `${i.lead.companySize} people`, i.lead.timeline, i.lead.interests.join(", ")].filter(Boolean).join(" · ") : events ? i.eventType : i.interest;
                  return (
                    <Tr key={i.id} className="h-14">
                      <Td className={cn(events && "max-md:py-2")}>
                        <RowLink href={withQ(`${requestHref(i)}?status=${status}`)}>{i.company}</RowLink>
                        <span className="block truncate text-[13px] text-muted-foreground">{[i.name, asked].filter(Boolean).join(" · ")}</span>
                        {/* A phone has no When column, and it's the first thing to know. */}
                        {events && i.when && <span className="block truncate text-[13px] text-muted-foreground md:hidden">{i.when}</span>}
                      </Td>
                      {i.lead ? (
                        <>
                          <Td className="hidden lg:table-cell">{TIER_LABELS[i.lead.tier]}</Td>
                          <Td className="hidden sm:table-cell">{i.lead.owner?.name ?? <span className="text-muted-foreground">Unassigned</span>}</Td>
                          <Td className="hidden tabular-nums md:table-cell">
                            {i.lead.nextStep ? (
                              <span className={cn(isOpenLead(i.status) && i.lead.nextStep < today && "text-geekdom-red")} title={isOpenLead(i.status) && i.lead.nextStep < today ? "This date has passed" : undefined}>
                                {tableDate(`${i.lead.nextStep}T18:00:00Z`)}
                              </span>
                            ) : (
                              <span className="text-muted-foreground">—</span>
                            )}
                          </Td>
                        </>
                      ) : events ? (
                        <>
                          <Td className="hidden md:table-cell">
                            <span className="block truncate" title={i.when ?? undefined}>{i.when || "—"}</span>
                          </Td>
                          <Td className="hidden lg:table-cell">{i.headcount || "—"}</Td>
                          {showRoom && (
                            <Td className="hidden sm:table-cell">
                              <Room request={i} holds={holds.get(i.id) ?? []} />
                            </Td>
                          )}
                        </>
                      ) : (
                        <Td className="hidden sm:table-cell">
                          {i.status === "accepted" ? "Accepted — talking" : <span className="text-muted-foreground">{i.status === "new" ? "Not answered yet" : "Declined"}</span>}
                        </Td>
                      )}
                      {showStatus && (
                        <Td className="hidden md:table-cell">
                          <InquiryStatusLabel status={i.status} />
                        </Td>
                      )}
                      <Td align="right" className="tabular-nums text-muted-foreground">
                        {waitingTab ? <span title={`Received ${tableDate(i.createdAt)}`}>{days <= 0 ? "Today" : `${days} ${days === 1 ? "day" : "days"}`}</span> : tableDate(i.createdAt)}
                      </Td>
                    </Tr>
                  );
                })}
              </tbody>
            </Table>
          </>
        )}
      </AdminSection>
    </>
  );
}

/** An event's room: the one held, or whether anyone still has to hold one. */
function Room({ request, holds }: { request: Inquiry; holds: Booking[] }) {
  const muted = (t: string) => <span className="text-muted-foreground">{t}</span>;
  const h = holds[0];
  if (h) {
    return (
      <span>
        {h.roomName} <span className="text-muted-foreground">· {dayLabel(centralDay(h.start)).split(", ")[1]}{holds.length > 1 ? ` +${holds.length - 1}` : ""}</span>
      </span>
    );
  }
  if (request.status === "accepted") return request.roomNotNeeded ? muted("Not needed") : <Status kind="todo">None held yet</Status>;
  return muted("—");
}
