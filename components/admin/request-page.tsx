import { notFound, redirect } from "next/navigation";
import { getInquiry, listInquiries } from "@/lib/admin/inquiries";
import { INQUIRY_COPY, INQUIRY_STATUS_LABELS, REQUEST_PATHS, requestHref, type InquiryKind } from "@/lib/inquiries";
import { isOpenLead, type LeadStatus } from "@/lib/leads";
import { LeadPanel } from "@/components/admin/lead-panel";
import { listAdminPeople } from "@/lib/admin/team";
import { requireAdmin } from "@/lib/auth/session";
import { can } from "@/lib/auth/roles";
import { InquiryStatusLabel, tableDate } from "@/components/admin/admin-ui";
import { RequestDecided, RequestDecision, RequestNotes, RequestProvider, RequestRooms } from "@/components/admin/inquiry-panel";
import { Answer, AnswerGroup, LinkList, MailLink, Properties, ReviewBody, ReviewHeader, SideCard, Timeline } from "@/components/admin/review-layout";
import { inquiryPosition, inquiryQuery, parseInquiryQueue } from "@/lib/admin/review-queue";
import { holdsForInquiry } from "@/lib/rooms/rooms";
import { centralDay, dayLabel, timeLabel } from "@/lib/rooms/rules";

export async function requestTitle(id: string) {
  return { title: (await getInquiry(id))?.company ?? "Request" };
}

/*
  ONE REQUEST, in the application's layout (components/admin/review-layout.tsx):
  the request on the left; contact, notes and history on the right with the
  yes or no pinned under them while it's new (components/admin/inquiry-panel.tsx).
  An EVENT also has its rooms (lib/rooms — a block linked by
  `heldFor.inquiryId`), first once it's accepted: "Hold a room" opens the
  Rooms page's block form already linked to this request.

  A TEAM & ENTERPRISE inquiry is a LEAD (lib/leads.ts): the same page, with
  the pipeline card (components/admin/lead-panel.tsx) in place of yes/no and
  notes, and where the company came from under its contact details.
*/
export async function RequestPage({ kind, id, params }: { kind: InquiryKind; id: string; params: Record<string, string | string[] | undefined> }) {
  const me = await requireAdmin();
  const [i, all] = await Promise.all([getInquiry(id), listInquiries().catch(() => [])]);
  if (!i) notFound();
  // Opened under another kind's page: send it to its own.
  if (i.kind !== kind) redirect(requestHref(i));
  const copy = INQUIRY_COPY[i.kind];
  const lead = i.lead;
  const now = new Date();
  const people = lead ? await listAdminPeople().catch(() => []) : [];
  const overdue = Boolean(lead?.nextStep && isOpenLead(i.status) && lead.nextStep < centralDay(now));
  const holds = i.kind === "event" ? await holdsForInquiry(i.id).catch(() => []) : [];

  const queue = parseInquiryQueue(params, kind, i.status);
  const qs = inquiryQuery(queue);
  const pos = inquiryPosition(all, queue, id);
  const at = (x: string | null | undefined) => (x ? `${REQUEST_PATHS[kind]}/${x}?${qs}` : null);
  const listHref = `${REQUEST_PATHS[kind]}?${qs}`;
  const afterHref = at(pos?.next) ?? at(pos?.prev) ?? listHref;
  const done = typeof params.done === "string" ? params.done : null;
  const isNew = i.status === "new";
  const rooms = kind === "event" && (
    <RequestRooms
      holds={holds.map((h) => ({
        id: h.id,
        href: `/portal/admin/rooms?day=${centralDay(h.start)}`,
        label: `${h.roomName}, ${dayLabel(centralDay(h.start))} · ${timeLabel(h.start)} – ${timeLabel(h.end)}`,
      }))}
    />
  );

  // [the form's question, the answer, the SHORT LABEL the row shows] — as on an application.
  const request: [string, string | null | undefined, string][] =
    i.kind === "event"
      ? [
          ["What kind of event", i.eventType, "Type"],
          ["How many people", i.headcount, "People"],
          ["When", i.when, "When"],
          ["Anything else", i.details, "Anything else"],
        ]
      : [
          ["What they're interested in", i.interest, "Interested in"],
          ["What they said", i.details, "What they said"],
        ];

  return (
    <>
      <ReviewHeader
        crumbs={[
          { href: REQUEST_PATHS[kind], label: copy.label },
          { href: listHref, label: queue.status === "all" ? "All" : queue.status === "open" ? "Open" : INQUIRY_STATUS_LABELS[queue.status] },
        ]}
        title={i.company}
        meta={[i.name, lead ? lead.jobTitle : i.kind === "event" ? i.eventType : "Studio partner", `Received ${tableDate(i.createdAt)}`]}
        status={<InquiryStatusLabel status={i.status} />}
        pager={pos && { index: pos.index, total: pos.total, prevHref: at(pos.prev), nextHref: at(pos.next), noun: "request" }}
        flash={done}
      />
      <RequestProvider key={i.id} inquiry={i} afterHref={afterHref}>
      <ReviewBody
        wide={!lead}
        pinned={isNew && copy.accept && copy.decline && <RequestDecision accept={copy.accept} decline={copy.decline} />}
        main={
          lead ? (
            <>
              <AnswerGroup title="What they're looking for">
                <Answer question="Interested in" label="Interested in">
                  {lead.interests.join("\n")}
                </Answer>
                {lead.seats !== null && (
                  <Answer question="How many people need access?" label="Need access">
                    {`${lead.seats} ${lead.seats === 1 ? "person" : "people"}`}
                  </Answer>
                )}
                {rowsOf([
                  ["Timeline", lead.timeline, "Timeline"],
                  ["Annual budget range", lead.budget, "Annual budget"],
                ])}
              </AnswerGroup>
              <AnswerGroup title="Their organization">
                {rowsOf([["Company size", lead.companySize && `${lead.companySize} people`, "Size"], ["Industry", lead.industry, "Industry"], ["San Antonio presence", lead.saPresence, "San Antonio"]])}
                {lead.website && (
                  <Answer question="Company website" label="Website">
                    <LinkList values={[lead.website]} />
                  </Answer>
                )}
              </AnswerGroup>
            </>
          ) : (
          <AnswerGroup title={i.kind === "event" ? "The event" : "The partnership"}>
            {request
              .filter(([, v]) => v?.trim())
              .map(([q, v, label]) => (
                <Answer key={q} question={q} label={label}>
                  {v}
                </Answer>
              ))}
          </AnswerGroup>
          )
        }
        side={
          <>
            {lead && (
              <LeadPanel
                key={i.id}
                id={i.id}
                status={i.status as LeadStatus}
                notes={i.notes}
                lead={lead}
                owners={people.filter((p) => !p.removed).map((p) => ({ email: p.email, name: p.name })).sort((a, b) => (a.name || a.email).localeCompare(b.name || b.email))}
                years={[0, 1].map((n) => String(Number(centralDay(now).slice(0, 4)) + n))}
                overdue={overdue}
                setUpHref={can(me.role, "members.money") ? `/portal/admin/members?add=1&request=${i.id}` : null}
              />
            )}
            {/* Accepted: the room is what's left to do. Declined: any room still held for it, then the way back. */}
            {!isNew && rooms}
            {!isNew && !lead && !(kind === "event" && i.status === "accepted") && <RequestDecided />}
            <SideCard title="Contact">
              <Properties
                rows={[
                  ["Name", i.name],
                  ...(lead?.jobTitle ? ([["Job title", lead.jobTitle]] as [string, React.ReactNode][]) : []),
                  ["Company", i.company],
                  ["Email", <MailLink key="e" email={i.email} />],
                  ...(lead?.phone ? ([["Phone", <a key="p" href={`tel:${lead.phone.replace(/[^+\d]/g, "")}`} className="underline decoration-clay decoration-1 underline-offset-2">{lead.phone}</a>]] as [string, React.ReactNode][]) : []),
                  ...(lead?.linkedin ? ([["LinkedIn", <LinkList key="l" values={[lead.linkedin]} />]] as [string, React.ReactNode][]) : []),
                ]}
              />
            </SideCard>
            {!lead && <RequestNotes />}
            {isNew && rooms}
            {lead && (lead.heardAbout || lead.pageUrl || Object.keys(lead.utm).length > 0) && (
              <SideCard title="Where they came from">
                <Properties
                  rows={[
                    ...(lead.heardAbout ? ([["Heard from", lead.heardAbout]] as [string, React.ReactNode][]) : []),
                    ...Object.entries(lead.utm).map(([k, val]) => [k.replace("utm_", "").replace(/^./, (c) => c.toUpperCase()), val] as [string, React.ReactNode]),
                    ...(lead.pageUrl ? ([["Sent from", lead.pageUrl.replace(/^https?:\/\/(www\.)?/, "")]] as [string, React.ReactNode][]) : []),
                  ]}
                />
              </SideCard>
            )}
            <SideCard title="History">
              <Timeline
                steps={[
                  { what: `${i.name} sent it`, when: i.createdAt },
                  ...i.decisions.map((d) => ({ what: `${d.by} ${d.outcome}`, when: d.at, note: d.note })),
                ]}
              />
            </SideCard>
          </>
        }
      />
      </RequestProvider>
    </>
  );
}

/** Answer rows for the questions they answered: [the form's question, the answer, the short label]. */
const rowsOf = (rows: [string, string | null | undefined, string][]) =>
  rows
    .filter(([, v]) => v?.trim())
    .map(([q, v, label]) => (
      <Answer key={q} question={q} label={label}>
        {v}
      </Answer>
    ));
