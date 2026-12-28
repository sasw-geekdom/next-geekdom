/**
 * THE INQUIRY EMAILS — event requests (/club "Host an event"), Studio
 * partner inquiries, and Team & Enterprise inquiries (/apply; a receipt only,
 * since a lead is worked by people, not by yes/no emails — lib/leads.ts), on the member emails' brand (./member-templates.ts),
 * editable in Settings → Emails. Each kind is its own email there.
 *
 *   requester  received → accepted | declined
 *   staff      new request
 *
 * Voice: short, specific about what happens next. A decline for an event
 * says why it usually happens (company events only, the calendar) without
 * pretending to know this one's reason.
 *
 * PURE (no server-only imports).
 */

import { escapeHtml } from "@/lib/email/templates";
import { button, details, editable, eyebrow, firstName, h1, muted, p, url, type Email } from "@/lib/email/member-templates";
import type { InquiryKind } from "@/lib/inquiries";

/** The kinds with a yes or a no to send. */
type Reviewed = Exclude<InquiryKind, "team">;

interface Who {
  name: string;
  company: string;
}

const WHO = (v: Who) => ({ "first name": firstName(v.name), company: v.company });
const simple = (t: Record<string, string>) => eyebrow(t.eyebrow) + h1(t.heading) + p(t.intro) + p(t.body2) + muted(t.note);

const eventReceived = editable<Who>(
  "event-request-received",
  {
    fields: {
      subject: "We have your event request",
      preheader: "Someone on the Geekdom team will be in touch about hosting it.",
      eyebrow: "Geekdom · Host an event",
      heading: "Thanks, {first name}. We have your request.",
      intro: "Someone on the Geekdom team will read it and get back to you about hosting {company}'s event — usually within a few business days.",
      note: "Anything to add in the meantime? Reply to this email.",
    },
    tokens: WHO,
  },
  simple,
);

const partnerReceived = editable<Who>(
  "partner-request-received",
  {
    fields: {
      subject: "We have your note about the Studio",
      preheader: "We'll be in touch about whether it's a fit.",
      eyebrow: "Geekdom Studio · Partners",
      heading: "Thanks, {first name}. We have your note.",
      intro: "We work with a small number of corporate partners each year. Someone on the Studio team will read about {company} and get back to you about whether it's a fit.",
    },
    tokens: WHO,
  },
  simple,
);

const teamReceived = editable<Who>(
  "team-inquiry-received",
  {
    fields: {
      subject: "We have your note about Geekdom",
      preheader: "Someone from our team will reach out within 2 business days.",
      eyebrow: "Geekdom Club · Team & Enterprise",
      heading: "Thanks, {first name}.",
      // The spec's own line.
      intro: "Someone from our team will reach out within 2 business days.",
      body2: "We'll talk through what {company} needs and which membership fits.",
      note: "Anything to add in the meantime? Reply to this email.",
    },
    tokens: WHO,
  },
  simple,
);

/** The moment they send it. */
export function inquiryReceivedEmail(kind: InquiryKind, v: Who): Email {
  if (kind === "team") return teamReceived(v);
  return kind === "event" ? eventReceived(v) : partnerReceived(v);
}

const eventAccepted = editable<Who>(
  "event-request-accepted",
  {
    fields: {
      subject: "Let's plan your event at Geekdom",
      preheader: "We'd like to host it. Someone will reach out to plan the details.",
      eyebrow: "Geekdom · Host an event",
      heading: "{first name}, we'd like to host it.",
      intro: "Good news: Geekdom can host {company}'s event. Someone on our team will reach out shortly to settle the date, the room, the setup and the cost.",
      note: "Questions before then? Reply to this email.",
    },
    tokens: WHO,
  },
  simple,
);

const partnerAccepted = editable<Who>(
  "partner-request-accepted",
  {
    fields: {
      subject: "Let's talk about the Studio",
      preheader: "We'd like to talk. Someone will reach out to set up a conversation.",
      eyebrow: "Geekdom Studio · Partners",
      heading: "{first name}, let's talk.",
      intro: "We'd like to talk with {company} about working with Studio companies. Someone on the Studio team will reach out to set up a conversation.",
      note: "Anything to share before then? Reply to this email.",
    },
    tokens: WHO,
  },
  simple,
);

/** Staff said yes. */
export function inquiryAcceptedEmail(kind: Reviewed, v: Who): Email {
  return kind === "event" ? eventAccepted(v) : partnerAccepted(v);
}

const eventDeclined = editable<Who>(
  "event-request-declined",
  {
    fields: {
      subject: "About your event request",
      preheader: "We're not able to host this one.",
      eyebrow: "Geekdom · Host an event",
      heading: "{first name}, thank you for thinking of Geekdom.",
      intro: "We're not able to host this event. It's usually the calendar, or a format the space isn't right for — we host company events, not private parties.",
      body2: "If your plans change, or you have another event in mind, we'd be glad to hear about it.",
    },
    tokens: WHO,
  },
  simple,
);

const partnerDeclined = editable<Who>(
  "partner-request-declined",
  {
    fields: {
      subject: "About partnering with the Studio",
      preheader: "It isn't the right fit for the Studio right now.",
      eyebrow: "Geekdom Studio · Partners",
      heading: "{first name}, thank you for reaching out.",
      intro: "We've read your note, and partnering with the Studio isn't the right fit right now. We work with very few partners at a time, so this says more about our capacity than about {company}.",
      body2: "If things change on your side, we'd be glad to hear from you again.",
    },
    tokens: WHO,
  },
  simple,
);

/** Staff said no. Kind, and honest about what usually decides it. */
export function inquiryDeclinedEmail(kind: Reviewed, v: Who): Email {
  return kind === "event" ? eventDeclined(v) : partnerDeclined(v);
}

type StaffVars = Who & { id: string; email: string; eventType?: string; headcount?: string; when?: string; interest?: string; details?: string; jobTitle?: string; phone?: string; website?: string; companySize?: string; industry?: string; saPresence?: string; interests?: string[]; seats?: number; timeline?: string; budget?: string };

const staffBody = (kind: InquiryKind) => (t: Record<string, string>, v: StaffVars) => {
  const rows: [string, string][] =
    kind === "event"
      ? [
          ["Company", v.company],
          ["Contact", `${v.name} · ${v.email}`],
          ["Event", v.eventType ?? "—"],
          ["People", v.headcount ?? "—"],
          ["When", v.when ?? "—"],
        ]
      : kind === "team"
        ? [
            ["Company", `${v.company}${v.website ? ` · ${v.website}` : ""}`],
            ["Contact", [v.name, v.jobTitle, v.email, v.phone].filter(Boolean).join(" · ")],
            ["Size", `${v.companySize ?? "—"} people`],
            ["Industry", v.industry ?? "—"],
            ["San Antonio", v.saPresence ?? "—"],
            ["Interested in", v.interests?.join(", ") ?? "—"],
            ...(v.seats ? [["Need access", `${v.seats} people`] as [string, string]] : []),
            ["Timeline", v.timeline ?? "—"],
            ...(v.budget ? [["Annual budget", v.budget] as [string, string]] : []),
          ]
        : [
          ["Company", v.company],
          ["Contact", `${v.name} · ${v.email}`],
          ["Interest", v.interest ?? "—"],
        ];
  return (
    eyebrow(t.eyebrow) +
    h1(t.heading) +
    details(rows) +
    (v.details ? muted("What they said") + p(escapeHtml(v.details)) : "") +
    button(url(`/portal/admin/requests/${v.id}`), t.button)
  );
};
const STAFF = (v: StaffVars) => ({ company: v.company, contact: v.name });

const eventStaff = editable<StaffVars>(
  "event-request-staff",
  {
    fields: {
      subject: "New event request: {company}",
      preheader: "{contact} at {company} sent an event request.",
      eyebrow: "Requests · Event request",
      heading: "{company} sent an event request.",
      button: "Review it",
    },
    tokens: STAFF,
  },
  staffBody("event"),
);

const partnerStaff = editable<StaffVars>(
  "partner-request-staff",
  {
    fields: {
      subject: "New Studio partner request: {company}",
      preheader: "{contact} at {company} sent a Studio partner request.",
      eyebrow: "Requests · Studio partner",
      heading: "{company} sent a Studio partner request.",
      button: "Review it",
    },
    tokens: STAFF,
  },
  staffBody("partner"),
);

const teamStaff = editable<StaffVars>(
  "team-inquiry-staff",
  {
    fields: {
      subject: "New Team & Enterprise inquiry: {company}",
      preheader: "{contact} at {company} asked about memberships. We promised a reply within 2 business days.",
      eyebrow: "Requests · Team & Enterprise",
      heading: "{company} asked about memberships.",
      button: "Open the lead",
    },
    tokens: STAFF,
  },
  staffBody("team"),
);

/** To staff: a new request, with everything they asked. */
export function inquiryStaffEmail(kind: InquiryKind, id: string, v: Who & Omit<StaffVars, "id" | keyof Who>): Email {
  if (kind === "team") return teamStaff({ ...v, id });
  return kind === "event" ? eventStaff({ ...v, id }) : partnerStaff({ ...v, id });
}
