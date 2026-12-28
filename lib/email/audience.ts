/*
  WHO A MEMBER EMAIL GOES TO (Settings → Emails → New email). The filters
  staff already know from Members and Invitations: everyone current, a
  plan, a tag, people who've never signed in, or people picked by hand —
  then anyone unticked comes off. Current members only (active, trialing,
  past due); former members are never in a list.

  PURE: the composer shows the count as staff choose; the server resolves
  it again at send time (lib/email/broadcasts.ts), so the browser never
  decides who gets an email.
*/

import type { PlanId } from "@/lib/membership";

export type AudienceKind = "all" | "plan" | "tag" | "never-signed-in" | "not-finished" | "people";

export interface Audience {
  kind: AudienceKind;
  plan?: PlanId;
  tag?: string;
  /** "people": the members picked. */
  ids?: string[];
  /** Unticked from the list the filter made. */
  removed?: string[];
}

export const AUDIENCE_LABELS: Record<AudienceKind, string> = {
  all: "Everyone current",
  plan: "By plan",
  tag: "By tag",
  "never-signed-in": "Never signed in to the portal",
  "not-finished": "Signed in, hasn't finished setting up",
  people: "People I pick",
};

export interface AudienceMember {
  id: string;
  name: string;
  email: string;
  plan: PlanId;
  tags: string[];
  signedIn: boolean;
  /** Finished the welcome flow (profile, terms, membership). */
  welcomed: boolean;
  /** Unsubscribed from Club announcements — never sent one. */
  unsubscribed: boolean;
}

/** The members a filter picks, before unsubscribes. */
export function pick(members: AudienceMember[], a: Audience): AudienceMember[] {
  const removed = new Set(a.removed ?? []);
  const base = members.filter((m) => {
    switch (a.kind) {
      case "all":
        return true;
      case "plan":
        return m.plan === a.plan;
      case "tag":
        return Boolean(a.tag) && m.tags.includes(a.tag!.toLowerCase());
      case "never-signed-in":
        return !m.signedIn;
      case "not-finished":
        return m.signedIn && !m.welcomed;
      case "people":
        return (a.ids ?? []).includes(m.id);
    }
  });
  return base.filter((m) => !removed.has(m.id));
}

/** Who it will actually go to, and who's left out for having unsubscribed. */
export function recipients(members: AudienceMember[], a: Audience): { to: AudienceMember[]; unsubscribed: AudienceMember[] } {
  const picked = pick(members, a);
  return { to: picked.filter((m) => !m.unsubscribed), unsubscribed: picked.filter((m) => m.unsubscribed) };
}

export function describeAudience(a: Audience, tagLabel?: (t: string) => string): string {
  switch (a.kind) {
    case "plan":
      return `${a.plan ? a.plan.charAt(0).toUpperCase() + a.plan.slice(1) : "A"} members`;
    case "tag":
      return a.tag ? `Tagged ${tagLabel ? tagLabel(a.tag) : a.tag}` : "A tag";
    default:
      return AUDIENCE_LABELS[a.kind];
  }
}

/** Every tag a current member carries, by its label where Tags & perks names it. */
export function tagOptions(members: { tags: string[] }[], defs: { name: string; label: string }[]): { value: string; label: string }[] {
  const used = new Set(members.flatMap((m) => m.tags));
  return [...used].sort().map((t) => ({ value: t, label: defs.find((d) => d.name === t)?.label ?? t }));
}
