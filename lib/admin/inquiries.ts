import "server-only";

import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS, type InquiryDoc } from "@/lib/firebase/collections";
import type { InquiryKind, RequestStatus } from "@/lib/inquiries";
import { suggestTier, type Tier } from "@/lib/leads";

/** A client-safe inquiry: Timestamps as ISO strings (see lib/admin/types.ts). */
export interface Inquiry {
  id: string;
  kind: InquiryKind;
  status: RequestStatus;
  company: string;
  name: string;
  email: string;
  eventType: string | null;
  headcount: string | null;
  when: string | null;
  interest: string | null;
  details: string | null;
  notes: string;
  /** An accepted event staff marked as needing no room. */
  roomNotNeeded: boolean;
  /** A Team & Enterprise inquiry's answers and pipeline (lib/leads.ts). Null for the other kinds. */
  lead: Lead | null;
  decisions: { outcome: string; by: string; at: string; note?: string }[];
  createdAt: string;
}

export interface Lead {
  jobTitle: string | null;
  phone: string | null;
  linkedin: string | null;
  website: string | null;
  companySize: string | null;
  industry: string | null;
  saPresence: string | null;
  interests: string[];
  seats: number | null;
  timeline: string | null;
  budget: string | null;
  heardAbout: string | null;
  pageUrl: string | null;
  utm: Record<string, string>;
  /** The tier in force: staff's pick, else the suggestion. */
  tier: Tier;
  tierSet: boolean;
  suggested: { tier: Tier; why: string };
  owner: { email: string; name: string } | null;
  estAnnualCents: number | null;
  nextStep: string | null;
}

const iso = (t?: { toDate(): Date } | null) => (t ? t.toDate().toISOString() : "");

function toLead(d: InquiryDoc): Lead {
  const suggested = suggestTier(d);
  return {
    jobTitle: d.jobTitle ?? null,
    phone: d.phone ?? null,
    linkedin: d.linkedin ?? null,
    website: d.website ?? null,
    companySize: d.companySize ?? null,
    industry: d.industry ?? null,
    saPresence: d.saPresence ?? null,
    interests: d.interests ?? [],
    seats: d.seats ?? null,
    timeline: d.timeline ?? null,
    budget: d.budget ?? null,
    heardAbout: d.heardAbout ?? null,
    pageUrl: d.pageUrl ?? null,
    utm: d.utm ?? {},
    tier: d.tier ?? suggested.tier,
    tierSet: Boolean(d.tier),
    suggested,
    owner: d.owner ?? null,
    estAnnualCents: d.estAnnualCents ?? null,
    nextStep: d.nextStep ?? null,
  };
}

function toInquiry(id: string, d: InquiryDoc): Inquiry {
  return {
    id,
    kind: d.kind,
    status: d.status,
    company: d.company,
    name: d.name,
    email: d.email,
    eventType: d.eventType ?? null,
    headcount: d.headcount ?? null,
    when: d.when ?? null,
    interest: d.interest ?? null,
    details: d.details ?? null,
    notes: d.notes ?? "",
    roomNotNeeded: Boolean(d.roomNotNeeded),
    lead: d.kind === "team" ? toLead(d) : null,
    decisions: (d.decisions ?? []).map((x) => ({ ...x, at: iso(x.at) })),
    createdAt: iso(d.createdAt),
  };
}

/** Every inquiry, newest first. Filtered by the caller — no composite index. */
export async function listInquiries(limit = 1000): Promise<Inquiry[]> {
  const snap = await getAdminDb().collection(COLLECTIONS.inquiries).orderBy("createdAt", "desc").limit(limit).get();
  return snap.docs.map((d) => toInquiry(d.id, d.data() as InquiryDoc));
}

export async function getInquiry(id: string): Promise<Inquiry | null> {
  if (!/^[\w-]{1,40}$/.test(id)) return null;
  const doc = await getAdminDb().collection(COLLECTIONS.inquiries).doc(id).get();
  return doc.exists ? toInquiry(doc.id, doc.data() as InquiryDoc) : null;
}
