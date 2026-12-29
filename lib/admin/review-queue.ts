import "server-only";

import { APPLICATION_STATUSES, type ApplicationStatus } from "@/lib/firebase/collections";
import { statusesOf, type InquiryKind, type RequestStatus } from "@/lib/inquiries";
import { isOpenLead } from "@/lib/leads";
import { planOf } from "@/lib/membership";
import type { Application } from "@/lib/admin/types";
import type { Inquiry } from "@/lib/admin/inquiries";

/*
  THE REVIEW QUEUES — the order a reviewer walks through, shared by each
  list and its detail page so Previous / Next on the detail page follows
  exactly the rows the reviewer was looking at.

  The list's tab and sort ride along in the row links (?status=&sort=&dir=
  for applications, ?status= for requests). A detail page opened
  without them (an email link) queues within its own stage, in its default order.
*/

type Params = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export type SortDir = "asc" | "desc";

/** Where an item sits in its queue, and its neighbors' ids. */
export interface Position {
  index: number;
  total: number;
  prev: string | null;
  next: string | null;
}

function position(ids: string[], id: string): Position | null {
  const index = ids.indexOf(id);
  if (index < 0) return null;
  return { index, total: ids.length, prev: ids[index - 1] ?? null, next: ids[index + 1] ?? null };
}

// ─── Applications ────────────────────────────────────────────────────────────

export const APPLICATION_SORTS = ["submitted", "name", "plan", "city"] as const;
export type ApplicationSort = (typeof APPLICATION_SORTS)[number];

export interface ApplicationQueue {
  status: ApplicationStatus | "all";
  sort: ApplicationSort;
  dir: SortDir;
}

/**
 * Where each column starts. By date, a stage still WAITING on someone opens
 * longest-waiting first (/apply promises a reply in two weeks, and newest
 * first left the overdue ones at the bottom); a decided one opens newest first.
 */
export const naturalDir = (s: ApplicationSort, status: ApplicationQueue["status"]): SortDir =>
  s !== "submitted" || status === "initial_review" || status === "team_review" ? "asc" : "desc";

/** The same sort on another tab: a default order becomes THAT tab's default; a chosen one stays. */
export const onStage = (q: ApplicationQueue, status: ApplicationQueue["status"]): ApplicationQueue => ({
  ...q,
  status,
  dir: q.dir === naturalDir(q.sort, q.status) ? naturalDir(q.sort, status) : q.dir,
});

export function parseApplicationQueue(p: Params, fallback: ApplicationStatus | "all" = "initial_review"): ApplicationQueue {
  const raw = one(p.status);
  const status = raw === "all" ? "all" : APPLICATION_STATUSES.includes(raw as ApplicationStatus) ? (raw as ApplicationStatus) : fallback;
  const sort = APPLICATION_SORTS.includes(one(p.sort) as ApplicationSort) ? (one(p.sort) as ApplicationSort) : "submitted";
  const d = one(p.dir);
  return { status, sort, dir: d === "asc" || d === "desc" ? d : naturalDir(sort, status) };
}

/** "status=team_review" — sort and dir only when they aren't the default. */
export function applicationQuery(q: ApplicationQueue): string {
  const sp = new URLSearchParams({ status: q.status });
  if (q.sort !== "submitted" || q.dir !== naturalDir(q.sort, q.status)) {
    sp.set("sort", q.sort);
    sp.set("dir", q.dir);
  }
  return sp.toString();
}

export function orderApplications(all: Application[], q: ApplicationQueue): Application[] {
  const key = (a: Application): string =>
    q.sort === "name" ? a.name.toLowerCase() : q.sort === "plan" ? planOf(a.plan).name : q.sort === "city" ? (a.city ?? "").toLowerCase() : a.createdAt ?? "";
  return (q.status === "all" ? all : all.filter((a) => a.status === q.status)).sort((a, b) => {
    const c = key(a).localeCompare(key(b));
    return q.dir === "asc" ? c : -c;
  });
}

export const applicationPosition = (all: Application[], q: ApplicationQueue, id: string) =>
  position(orderApplications([...all], q).map((a) => a.id), id);

// ─── Requests ────────────────────────────────────────────────────────────────

export interface InquiryQueue {
  kind: InquiryKind;
  /** "open" is a lead's opening view: everything still being worked. */
  status: RequestStatus | "all" | "open";
}

/** One kind's list, from its own page's address. `fallback`: a request opened from an email queues within its own status. */
export function parseInquiryQueue(p: Params, kind: InquiryKind, fallback?: RequestStatus): InquiryQueue {
  const s = one(p.status);
  const known = s === "all" || (s === "open" && kind === "team") || statusesOf(kind).includes(s as RequestStatus);
  const otherwise = kind === "team" ? (fallback && !isOpenLead(fallback) ? fallback : "open") : (fallback ?? "new");
  return { kind, status: known ? (s as InquiryQueue["status"]) : otherwise };
}

export const inquiryQuery = (q: InquiryQueue) => new URLSearchParams({ status: q.status }).toString();

/**
 * Newest first — listInquiries already reads them that way — except what's
 * still NEW: longest wait first, like the applications. A lead's "open"
 * view is a to-do list instead: nobody's answered yet first, then by next
 * step (soonest first), then the ones with no date.
 */
export function orderInquiries(all: Inquiry[], q: InquiryQueue): Inquiry[] {
  const shown = all.filter((i) => i.kind === q.kind && (q.status === "all" || (q.status === "open" ? isOpenLead(i.status) : i.status === q.status)));
  if (q.status === "new") return shown.reverse();
  if (q.status !== "open") return shown;
  const rank = (i: Inquiry) => (i.status === "new" ? "0" : i.lead?.nextStep ? `1${i.lead.nextStep}` : "2");
  return shown.sort((a, b) => rank(a).localeCompare(rank(b)) || b.createdAt.localeCompare(a.createdAt));
}

export const inquiryPosition = (all: Inquiry[], q: InquiryQueue, id: string) =>
  position(orderInquiries(all, q).map((i) => i.id), id);
