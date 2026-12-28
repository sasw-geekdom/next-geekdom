import { NextResponse } from "next/server";
import { Timestamp } from "firebase-admin/firestore";
import { isBot } from "@/lib/botid";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS, type InquiryDoc } from "@/lib/firebase/collections";
import { fieldErrors, inquirySchema, stripUndefined, type InquiryInput } from "@/lib/validation/schemas";
import { EVENTS_NOTIFY_TO, LEADS_NOTIFY_TO, PARTNER_NOTIFY_TO, sendSafely } from "@/lib/email/resend";
import { inquiryReceivedEmail, inquiryStaffEmail } from "@/lib/email/inquiry-templates";
import { IS_PREVIEW } from "@/lib/preview";
import { slackClubOps } from "@/lib/slack";
import { url } from "@/lib/email/member-templates";

/*
  EVENT REQUESTS, STUDIO PARTNER AND TEAM & ENTERPRISE INQUIRIES —
  /api/apply's shape, for lib/inquiries.ts. BotID first (and listed in instrumentation-client.ts's
  `protect`, or production flags every real visitor as a bot), the honeypot,
  zod, a double-submit guard, the save, then the emails: "we have it" to
  the requester and a notice to staff. Email is best-effort — the request is
  saved either way.
*/

const DUPLICATE_WINDOW_MS = 10 * 60 * 1000;

/** The form's answers as they're kept: one name, and what "Other" meant in place of "Other". */
function stored(input: InquiryInput) {
  if (input.kind !== "team") return input;
  const { firstName, lastName, industryOther, heardAboutOther, utm, ...rest } = input;
  return {
    ...rest,
    name: `${firstName} ${lastName}`.trim(),
    industry: rest.industry === "Other" && industryOther ? `Other: ${industryOther}` : rest.industry,
    ...(rest.heardAbout ? { heardAbout: rest.heardAbout === "Other" && heardAboutOther ? `Other: ${heardAboutOther}` : rest.heardAbout } : {}),
    ...(utm && Object.keys(utm).length ? { utm: utm as Record<string, string> } : {}),
  };
}

export async function POST(request: Request) {
  if (await isBot()) return NextResponse.json({ error: "Access denied." }, { status: 403 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid body." }, { status: 400 });
  }

  // Honeypot: answer 200 so a bot learns nothing.
  if (typeof body === "object" && body !== null && (body as { company_url?: unknown }).company_url) {
    return NextResponse.json({ ok: true });
  }

  const parsed = inquirySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Please check the highlighted fields.", fields: fieldErrors(parsed.error) }, { status: 400 });
  }
  const input = stored(parsed.data);
  if (IS_PREVIEW) return NextResponse.json({ ok: true, preview: true });

  try {
    // The same person sending the same kind twice in a few minutes is a
    // double click, not a second request. One equality filter: no index.
    const since = Date.now() - DUPLICATE_WINDOW_MS;
    const earlier = await getAdminDb().collection(COLLECTIONS.inquiries).where("email", "==", input.email).get();
    if (earlier.docs.some((d) => (d.data() as InquiryDoc).kind === input.kind && (d.data() as InquiryDoc).createdAt.toMillis() >= since)) {
      return NextResponse.json({ ok: true, duplicate: true });
    }

    const doc = stripUndefined<Partial<InquiryDoc>>({ ...input, status: "new", decisions: [], createdAt: Timestamp.now() });
    const ref = await getAdminDb().collection(COLLECTIONS.inquiries).add(doc);

    const received = inquiryReceivedEmail(input.kind, input);
    const staff = inquiryStaffEmail(input.kind, ref.id, input);
    const notify = { event: EVENTS_NOTIFY_TO, partner: PARTNER_NOTIFY_TO, team: LEADS_NOTIFY_TO }[input.kind];
    await Promise.all([
      sendSafely({ to: input.email, mail: received }),
      notify.length
        ? sendSafely({ to: notify, mail: staff, replyTo: input.email })
        : Promise.resolve(false),
      input.kind === "team"
        ? slackClubOps(`New Team & Enterprise inquiry: ${input.company} — ${input.companySize} people, ${input.timeline}. ${input.name}, ${input.jobTitle}.`, {
            label: "Open it in the admin",
            url: url(`/portal/admin/requests/${ref.id}`),
          })
        : Promise.resolve(false),
    ]);
    return NextResponse.json({ ok: true, id: ref.id });
  } catch (error) {
    console.error("[inquiries] failed", error);
    return NextResponse.json({ error: "We couldn't send that. Please try again." }, { status: 500 });
  }
}
