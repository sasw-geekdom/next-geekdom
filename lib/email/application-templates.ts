/**
 * THE APPLICATION WORKFLOW'S EMAILS — every message the two-step review
 * sends, in the member emails' brand (./member-templates.ts: Bone, square
 * corners, the red wordmark, Graphite buttons). Editable in Settings →
 * Emails (`editable()`): the words are fields, the facts stay in code.
 *
 *   applicant  received → (declined | approved [+ payment link])
 *   staff      new application (for research) → ready for the team
 *
 * Voice: short declaratives, no "we're thrilled", and a decline that is
 * kind without being vague. Never the generosity line in a decline — said
 * to someone being turned away it reads as a verdict on them.
 *
 * PURE (no server-only imports), like the templates it builds on.
 */

import { LUMA_CALENDAR_URL } from "@/lib/site";
import { escapeHtml } from "@/lib/email/templates";
import { formatPrice, planOf, planPrice, type PlanId } from "@/lib/membership";
import { RECOMMENDATION_LABELS, type ResearchRecommendation } from "@/lib/application-research";
import { button, details, editable, eyebrow, firstName, h1, link, muted, p, rule, url, type Email, type Token } from "@/lib/email/member-templates";

const plainPlan = (id: PlanId | undefined) => {
  const plan = planOf(id);
  return `${plan.name} — ${planPrice(plan).replace("’", "'")}`;
};

const calendar = (label: string): Token => ({ html: link(LUMA_CALENDAR_URL, label), text: `${label} (${LUMA_CALENDAR_URL})` });
const NAME = (v: { name: string }) => ({ "first name": firstName(v.name) });

// ─── To the applicant ───────────────────────────────────────────────────────

/** The moment they submit. */
export const applicationReceivedEmail = editable<{ name: string; plan?: PlanId }>(
  "application-received",
  {
    fields: {
      subject: "We have your Geekdom application",
      preheader: "A person on the Geekdom team reads every application. We respond within two weeks.",
      eyebrow: "Geekdom Club · Application",
      heading: "Thanks, {first name}. We have your application.",
      intro: "A person on the Geekdom team reads every application. We respond within two weeks, either way.",
      note: "While you wait, come to something — most of what happens on the floor is on {calendar link}, and a lot of it is open.",
    },
    tokens: (v) => ({ ...NAME(v), "calendar link": calendar("our calendar") }),
  },
  (t, v) => eyebrow(t.eyebrow) + h1(t.heading) + p(t.intro) + details([["Membership", plainPlan(v.plan)]]) + muted(t.note),
);

/** Declined at either step. Kind, specific about what happens next, never a verdict. */
export const applicationDeclinedEmail = editable<{ name: string }>(
  "application-declined",
  {
    fields: {
      subject: "Your Geekdom application",
      preheader: "We've read your application and can't offer a membership right now.",
      eyebrow: "Geekdom Club · Application",
      heading: "{first name}, thank you for applying.",
      intro: "We've read your application, and we're not able to offer you a membership right now.",
      body2: "That isn't a judgment of you or what you're building. The Club is small on purpose, and the timing and the mix of people in the room matter as much as anything on the form.",
      body3: "Plenty of what happens at Geekdom is open to everyone. You're welcome at our public events — they're on {calendar link}.",
      note: "You're welcome to apply again later. If something has changed, tell us in the new application.",
    },
    tokens: (v) => ({ ...NAME(v), "calendar link": calendar("the calendar") }),
  },
  (t) => eyebrow(t.eyebrow) + h1(t.heading) + p(t.intro) + p(t.body2) + p(t.body3) + muted(t.note),
);

/*
  The team said yes — four versions:
    · Solo / Team with a checkout link: pay, then sign in and fill in the profile.
    · Solo / Team without one (Stripe not connected yet): the link follows.
    · Enterprise: they're a member already (terms are agreed off the site),
      so straight to the portal.
    · Complimentary, on a perk tag (lib/perks.ts): a member already, with
      nothing to pay — so no payment link, and it says until when.
*/
type Approved = { name: string; plan?: PlanId; checkoutUrl: string | null };
const APPROVED = (v: Approved) => ({ ...NAME(v), plan: planOf(v.plan).name, "sign-in address": { html: link(url("/sign-in"), url("/sign-in").replace(/^https?:\/\//, "")), text: url("/sign-in") } });
const yes = {
  eyebrow: "Geekdom Club · Welcome",
  heading: "{first name}, you're in.",
  intro: "The Geekdom team has read your application, and the answer is yes. Congratulations.",
};

const approvedPayEmail = editable<Approved>(
  "application-approved",
  {
    fields: {
      subject: "You're in: welcome to Geekdom",
      preheader: "Your application was approved. Start your membership, then fill in your profile.",
      ...yes,
      body2: "To start your {plan} membership, set up your payment. It takes a minute.",
      button: "Start your membership",
      note: "Once your membership starts, sign in to the member portal at {sign-in address} with this email address — no password — and fill in your profile.",
    },
    tokens: APPROVED,
  },
  (t, v) =>
    eyebrow(t.eyebrow) + h1(t.heading) + p(t.intro) + p(t.body2) + details([["Membership", plainPlan(v.plan)]]) + button(v.checkoutUrl ?? url("/sign-in"), t.button) + (t.note ? rule() + muted(t.note) : ""),
);

const approvedLinkLaterEmail = editable<Approved>(
  "application-approved-link-later",
  {
    fields: {
      subject: "You're in: welcome to Geekdom",
      preheader: "Your application was approved. Start your membership, then fill in your profile.",
      ...yes,
      body2: "Your {plan} membership is ready to start. We'll send your payment link in a separate email shortly.",
      note: "Once your membership starts, sign in to the member portal at {sign-in address} with this email address — no password — and fill in your profile.",
    },
    tokens: APPROVED,
  },
  (t, v) => eyebrow(t.eyebrow) + h1(t.heading) + p(t.intro) + p(t.body2) + details([["Membership", plainPlan(v.plan)]]) + (t.note ? rule() + muted(t.note) : ""),
);

const approvedEnterpriseEmail = editable<Approved>(
  "application-approved-enterprise",
  {
    fields: {
      subject: "You're in: welcome to Geekdom",
      preheader: "Your application was approved. Sign in to the member portal and fill in your profile.",
      ...yes,
      body2: "Your membership is ready. We'll be in touch about the terms of your Enterprise plan.",
      body3: "Start by signing in to the member portal with this email address — no password — and filling in your profile, so members know who you are and what to ask you about.",
      button: "Sign in to the member portal",
    },
    tokens: APPROVED,
  },
  (t) => eyebrow(t.eyebrow) + h1(t.heading) + p(t.intro) + p(t.body2) + p(t.body3) + button(url("/sign-in"), t.button),
);

/** Approved with nothing to pay — "DEVSA community" and the like. `until` is a written date, or null for no end. */
export const applicationApprovedCompEmail = editable<{ name: string; plan?: PlanId; perk: string; until: string | null }>(
  "application-approved-complimentary",
  {
    fields: {
      subject: "You're in: welcome to Geekdom",
      preheader: "Your application was approved, and your membership is complimentary. Sign in to get started.",
      ...yes,
      body2: "Your {plan} membership is complimentary, courtesy of {perk}. There's nothing to pay.",
      body3: "Start by signing in to the member portal with this email address — no password — and filling in your profile, so members know who you are and what to ask you about. We'll also ask for a card to keep on file. Nothing is charged while your membership is complimentary.",
      button: "Sign in to the member portal",
    },
    tokens: (v) => ({ ...NAME(v), plan: planOf(v.plan).name, perk: v.perk }),
  },
  (t, v) =>
    eyebrow(t.eyebrow) +
    h1(t.heading) +
    p(t.intro) +
    p(t.body2) +
    details([
      ["Membership", planOf(v.plan).name],
      ["Complimentary", v.until ? `until ${v.until}` : "No end date"],
      // What it costs afterwards, said at the yes: onboarding asks for the card and shows no price.
      ...(v.until && planOf(v.plan).priceCents !== null ? [["After that", `${formatPrice(planOf(v.plan).priceCents!)}/month, on the card you add`] as [string, string]] : []),
    ]) +
    p(t.body3) +
    button(url("/sign-in"), t.button),
);

export function applicationApprovedEmail(v: Approved): Email {
  if (planOf(v.plan).id === "enterprise") return approvedEnterpriseEmail(v);
  return v.checkoutUrl ? approvedPayEmail(v) : approvedLinkLaterEmail(v);
}

/** Staff re-send (or first send, once Stripe is connected) of the payment link. */
export const paymentLinkEmail = editable<{ name: string; plan?: PlanId; checkoutUrl: string }>(
  "payment-link",
  {
    fields: {
      subject: "Your Geekdom membership: payment link",
      preheader: "Set up your payment to start your membership.",
      eyebrow: "Geekdom Club · Membership",
      heading: "{first name}, here's your payment link.",
      intro: "Set up your payment to start your {plan} membership.",
      button: "Start your membership",
      note: "Then sign in to the member portal with this email address and fill in your profile.",
    },
    tokens: (v) => ({ ...NAME(v), plan: planOf(v.plan).name }),
  },
  (t, v) => eyebrow(t.eyebrow) + h1(t.heading) + p(t.intro) + details([["Membership", plainPlan(v.plan)]]) + button(v.checkoutUrl, t.button) + muted(t.note),
);

/**
 * THE PAYMENT REMINDER — sent once, automatically, a week after an approved
 * Solo or Team applicant was sent their payment link and hasn't paid
 * (app/api/cron/payment-reminders). A FRESH link: Stripe's checkout links
 * expire, so the first one is likely dead by now. Warm, not a dun.
 */
export const paymentReminderEmail = editable<{ name: string; plan?: PlanId; checkoutUrl: string }>(
  "payment-reminder",
  {
    fields: {
      subject: "Your Geekdom membership is waiting",
      preheader: "Your place in the Club is held — one step to start it.",
      eyebrow: "Geekdom Club · Membership",
      heading: "{first name}, your place in the Club is waiting.",
      intro: "You were approved for a {plan} membership, and we'd love to have you in the room. The last step is setting up your payment.",
      button: "Start your membership",
      note: "This link is new — the one we sent before may have expired. Questions, or need a different start date? Reply to this email.",
    },
    tokens: (v) => ({ ...NAME(v), plan: planOf(v.plan).name }),
  },
  (t, v) => eyebrow(t.eyebrow) + h1(t.heading) + p(t.intro) + details([["Membership", plainPlan(v.plan)]]) + button(v.checkoutUrl, t.button) + muted(t.note),
);

// ─── To staff ───────────────────────────────────────────────────────────────

interface StaffVars {
  id: string;
  name: string;
  email: string;
  company?: string;
  plan?: PlanId;
  city?: string;
  /** "Which best describes you?" */
  describes: string[];
  brag?: string;
  building: string;
}

const review = (id: string) => url(`/portal/admin/applications/${id}`);
const excerpt = (s: string) => escapeHtml(s.length > 400 ? `${s.slice(0, 397)}…` : s);

/** A new application, for the researcher (Monica). The applicant's answers are theirs, in code. */
export const newApplicationEmail = editable<StaffVars>(
  "application-new-staff",
  {
    fields: {
      subject: "New application: {applicant}",
      preheader: "{plan} membership — ready for research.",
      eyebrow: "Applications · Research",
      heading: "{applicant} applied.",
      button: "Start the research",
    },
    tokens: (v) => ({ applicant: v.name, plan: planOf(v.plan).name }),
  },
  (t, v) =>
    eyebrow(t.eyebrow) +
    h1(t.heading) +
    details([
      ["Membership", plainPlan(v.plan)],
      ["Email", v.email],
      ["City", v.city || "—"],
      ["Company", v.company || "—"],
    ]) +
    (v.brag ? muted("In one sentence") + p(excerpt(v.brag)) : "") +
    (v.describes.length ? muted(`Describes themselves as: ${escapeHtml(v.describes.join(" · "))}`) : "") +
    muted("What they're building") +
    p(excerpt(v.building)) +
    button(review(v.id), t.button),
);

/**
 * Research done — for the team. A POINTER, NOT THE WRITE-UP: the research
 * is read on the application page (with the answers and every link), and
 * notes about a person don't belong in inboxes. Who, the recommendation,
 * the link.
 */
export const teamReviewEmail = editable<StaffVars & { by: string; recommendation: ResearchRecommendation | null }>(
  "application-team-review",
  {
    fields: {
      subject: "Ready for the team: {applicant}",
      preheader: "{researcher} finished the research on {applicant}.",
      eyebrow: "Applications · Team review",
      heading: "{applicant} is ready for the team.",
      intro: "{researcher} finished the research. The write-up and every link are on the application, for the next team meeting.",
      button: "Open the research",
    },
    tokens: (v) => ({ applicant: v.name, researcher: v.by }),
  },
  (t, v) =>
    eyebrow(t.eyebrow) +
    h1(t.heading) +
    p(t.intro) +
    details([
      ["Recommendation", v.recommendation ? RECOMMENDATION_LABELS[v.recommendation] : "No recommendation"],
      ["Membership", plainPlan(v.plan)],
      ["City", v.city || "—"],
      ["Company", v.company || "—"],
    ]) +
    button(review(v.id), t.button),
);
