import { notFound } from "next/navigation";
import { getInquiry, listInquiries } from "@/lib/admin/inquiries";
import { INQUIRY_COPY, INQUIRY_STATUS_LABELS } from "@/lib/inquiries";
import { isOpenLead, type LeadStatus } from "@/lib/leads";
import { LeadPanel } from "@/components/admin/lead-panel";
import { listAdminPeople } from "@/lib/admin/team";
import { requireAdmin } from "@/lib/auth/session";
import { can } from "@/lib/auth/roles";
import { InquiryStatusLabel, tableDate } from "@/components/admin/admin-ui";
import { InquiryPanel } from "@/components/admin/inquiry-panel";
import { Answer, AnswerGroup, LinkList, MailLink, Properties, ReviewBody, ReviewHeader, SideCard, Timeline } from "@/components/admin/review-layout";
import { inquiryPosition, inquiryQuery, parseInquiryQueue } from "@/lib/admin/review-queue";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { holdsForInquiry } from "@/lib/rooms/rooms";
import { centralDay, dayLabel, timeLabel } from "@/lib/rooms/rules";

export async function generateMetadata(props: PageProps<"/portal/admin/requests/[id]">) {
  const { id } = await props.params;
  return { title: (await getInquiry(id))?.company ?? "Request" };
}

/*
  ONE REQUEST, in the application's layout (components/admin/review-layout.tsx):
  the request on the left, the decision, notes, contact and history on the
  right, Previous / Next through the list it came from. An EVENT request
  also shows the rooms held for it (lib/rooms — a block linked by
  `heldFor.inquiryId`) and "Hold a room", which opens the Rooms page's
  block form already linked to this request.

  A TEAM & ENTERPRISE inquiry is a LEAD (lib/leads.ts): the same page, with
  the pipeline card (components/admin/lead-panel.tsx) in place of yes/no and
  notes, and where the company came from under its contact details.
*/
export default async function RequestPage(props: PageProps<"/portal/admin/requests/[id]">) {
  const { id } = await props.params;
  const params = await props.searchParams;
  const [i, all] = await Promise.all([getInquiry(id), listInquiries().catch(() => [])]);
  if (!i) notFound();
  const copy = INQUIRY_COPY[i.kind];
  const lead = i.lead;
  const now = new Date();
  const [me, people] = lead ? await Promise.all([requireAdmin(), listAdminPeople().catch(() => [])]) : [null, []];
  const overdue = Boolean(lead?.nextStep && isOpenLead(i.status) && lead.nextStep < centralDay(now));
  const holds = i.kind === "event" ? await holdsForInquiry(i.id, new Date().getTime()).catch(() => []) : [];

  const queue = parseInquiryQueue(params, { kind: i.kind, status: i.status });
  const qs = inquiryQuery(queue);
  const pos = inquiryPosition(all, queue, id);
  const at = (x: string | null | undefined) => (x ? `/portal/admin/requests/${x}?${qs}` : null);
  const listHref = `/portal/admin/requests?${qs}`;
  const afterHref = at(pos?.next) ?? at(pos?.prev) ?? listHref;
  const done = typeof params.done === "string" ? params.done : null;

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
          { href: `/portal/admin/requests?kind=${i.kind}`, label: copy.label },
          { href: listHref, label: queue.status === "all" ? "All" : queue.status === "open" ? "Open" : INQUIRY_STATUS_LABELS[queue.status] },
        ]}
        title={i.company}
        meta={[i.name, lead ? lead.jobTitle : i.kind === "event" ? i.eventType : "Studio partner", `Received ${tableDate(i.createdAt)}`]}
        status={<InquiryStatusLabel status={i.status} />}
        pager={pos && { index: pos.index, total: pos.total, prevHref: at(pos.prev), nextHref: at(pos.next), noun: "request" }}
        flash={done}
      />
      <ReviewBody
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
                setUpHref={me && can(me.role, "members.money") ? `/portal/admin/members?add=1&request=${i.id}` : null}
              />
            )}
            {copy.accept && copy.decline && <InquiryPanel
              key={i.id}
              inquiry={i}
              accept={copy.accept}
              decline={copy.decline}
              afterHref={afterHref}
              rooms={
                i.kind === "event" ? (
                  <SideCard title="Rooms">
                    {holds.length > 0 ? (
                      <ul className="mb-3 flex flex-col gap-2 text-sm">
                        {holds.map((h) => (
                          <li key={h.id}>
                            <Link href={`/portal/admin/rooms?day=${centralDay(h.start)}`} className="text-graphite underline decoration-clay decoration-1 underline-offset-2">
                              {h.roomName}, {dayLabel(centralDay(h.start))} · {timeLabel(h.start)} – {timeLabel(h.end)}
                            </Link>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="mb-3 text-sm text-muted-foreground">No room held yet.</p>
                    )}
                    <Link href={`/portal/admin/rooms?inquiry=${i.id}`} className="inline-flex items-center gap-1.5 text-sm text-graphite underline decoration-clay decoration-1 underline-offset-2">
                      {holds.length ? "Hold another room" : "Hold a room"}
                      <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.8} />
                    </Link>
                  </SideCard>
                ) : undefined
              }
            />}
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
