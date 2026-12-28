/*
  TEAM & ENTERPRISE INQUIRIES — Leslie's spec (Dec 17, 2026). A company no
  longer applies like a person: every one has a conversation first, and
  staff set the account up once it's won (Geekdom confirmed, Dec 28).

  ONE FORM for both tiers — most companies can't tell which they are, so
  Geekdom assigns the tier. It's the third kind of request
  (lib/inquiries.ts, kind "team"), in the same inbox as event and Studio
  requests, but worked as a LEAD: a status that moves through a pipeline, an
  owner, a tier, a value and a next step — not one yes or no. Moving a lead
  never emails the company; staff are already talking to them.

  PURE (no server-only imports): the form, the API and the admin read it.
*/

export const COMPANY_SIZES = ["1–10", "11–50", "51–200", "201–1,000", "1,000+"] as const;
export const SA_PRESENCE = ["HQ here", "Local office", "Considering SA", "Not in SA"] as const;
export const LEAD_INTERESTS = [
  "Space for our team",
  "Memberships for team members",
  "Access to Studio startups and dealflow",
  "Sponsoring programs",
  "Meeting or event space",
  "Not sure yet",
] as const;
export const TIMELINES = ["ASAP", "1–3 months", "3–6 months", "Just exploring"] as const;
export const BUDGETS = ["Under $5K", "$5–10K", "$10–25K", "$25K+", "Not sure yet"] as const;
/** OURS, until Geekdom sends theirs: the spec says "Short list + Other". */
export const INDUSTRIES = [
  "Technology",
  "Healthcare and biosciences",
  "Cybersecurity and defense",
  "Finance and insurance",
  "Real estate and construction",
  "Professional services",
  "Manufacturing and logistics",
  "Energy",
  "Education",
  "Government and nonprofit",
  "Retail and hospitality",
  "Other",
] as const;

export const LEAD_THANKS = "Thanks — someone from our team will reach out within 2 business days.";

// ─── The pipeline (admin only) ──────────────────────────────────────────────

export const LEAD_STATUSES = ["new", "contacted", "call_booked", "proposal_sent", "won", "lost", "not_a_fit"] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];
export const LEAD_STATUS_LABELS: Record<LeadStatus, string> = {
  new: "New",
  contacted: "Contacted",
  call_booked: "Call booked",
  proposal_sent: "Proposal sent",
  won: "Won",
  lost: "Lost",
  not_a_fit: "Not a fit",
};
const CLOSED: readonly string[] = ["won", "lost", "not_a_fit"];
/** Still being worked — the tab's opening view, and what a next-step date applies to. */
export const isOpenLead = (status: string) => !CLOSED.includes(status);

export const TIERS = ["team", "enterprise"] as const;
export type Tier = (typeof TIERS)[number];
export const TIER_LABELS: Record<Tier, string> = { team: "Team", enterprise: "Enterprise" };

/** The spec's rule, and why it says so. Staff can override it. */
export function suggestTier(l: { companySize?: string | null; budget?: string | null; interests?: readonly string[] | null }): { tier: Tier; why: string } {
  const why = [
    (l.companySize === "201–1,000" || l.companySize === "1,000+") && `${l.companySize} people`,
    l.budget === "$25K+" && "$25K+ budget",
    l.interests?.includes("Access to Studio startups and dealflow") && "wants Studio dealflow",
  ].filter(Boolean);
  return why.length ? { tier: "enterprise", why: why.join(", ") } : { tier: "team", why: "none of the Enterprise signs" };
}

/** What the admin's save sends: only the fields that changed. Null clears one. */
export interface LeadPatch {
  status?: LeadStatus;
  /** Null goes back to the suggestion. */
  tier?: Tier | null;
  ownerEmail?: string | null;
  estAnnualCents?: number | null;
  /** YYYY-MM-DD. */
  nextStep?: string | null;
  notes?: string;
}
