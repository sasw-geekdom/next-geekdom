import "server-only";

import { Timestamp } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS, type ActivityDoc } from "@/lib/firebase/collections";
import { INQUIRY_COPY, INQUIRY_KINDS, type InquiryKind } from "@/lib/inquiries";
import type { SessionUser } from "@/lib/auth/roles";

/*
  THE ADMIN'S EDIT HISTORY — one `activity` doc per staff change: who, what,
  to which thing, when. Several people publish notes and edit events; this is
  the answer to "who changed that?".

  APPENDED AFTER THE WRITE SUCCEEDS, AND NEVER ALLOWED TO FAIL IT. A log
  that can't be written is reported to the server log and the change stands
  — losing a history line is better than refusing the edit it describes.

  Not every save: a Field Note's draft autosaves every 30 seconds, and a
  line per autosave would bury everything else. Drafts appear when they are
  created, published, unpublished, featured or deleted.

  Read with one `orderBy("at")` — no composite index, so a new database
  (a preview's) works without setup. Filtering by area happens after the read.
*/

/** What an entry is filed under. "inquiries" is only ever READ, from before the kinds had their own pages. */
export type ActivityArea = Exclude<ActivityDoc["area"], "inquiries">;

/** The area each kind of request is filed under. */
export const REQUEST_AREAS = { event: "event-requests", partner: "studio-partners", team: "team-enterprise" } as const satisfies Record<InquiryKind, ActivityArea>;

/** An old "inquiries" entry says its kind at the end of its label: "Acme (event request)". */
const areaOf = (a: Pick<ActivityDoc, "area" | "label">): ActivityArea =>
  a.area !== "inquiries" ? a.area : REQUEST_AREAS[INQUIRY_KINDS.find((k) => a.label.endsWith(`(${INQUIRY_COPY[k].noun})`)) ?? "event"];

export const AREA_LABELS: Record<ActivityArea, string> = {
  events: "Events",
  "field-notes": "Field Notes",
  portfolio: "Portfolio",
  members: "Members",
  applications: "Club applications",
  "photo-wall": "Photo archive",
  "member-resources": "Member resources",
  "event-requests": INQUIRY_COPY.event.label,
  "studio-partners": INQUIRY_COPY.partner.label,
  "team-enterprise": INQUIRY_COPY.team.label,
  rooms: "Rooms",
  "site-copy": "Site copy",
  terms: "Terms",
  team: "Admin access",
  perks: "Tags & perks",
  emails: "Emails",
};

export interface ActivityEntry {
  id: string;
  at: string; // ISO
  actor: string;
  area: ActivityArea;
  action: string;
  label: string;
  href: string | null;
}

export async function logActivity(
  user: Pick<SessionUser, "email" | "name">,
  entry: { area: ActivityArea; action: string; label: string; href?: string },
): Promise<void> {
  try {
    const doc: ActivityDoc = {
      at: Timestamp.now(),
      actor: { email: user.email, name: user.name ?? null },
      area: entry.area,
      action: entry.action,
      label: entry.label.slice(0, 200) || "Untitled",
      ...(entry.href ? { href: entry.href } : {}),
    };
    await getAdminDb().collection(COLLECTIONS.activity).add(doc);
  } catch (err) {
    console.error("[activity] couldn't record", entry.area, entry.action, err);
  }
}

/** The newest changes first. Uncached: it's the admin's own view. */
export async function listActivity(limit = 100): Promise<ActivityEntry[]> {
  const snap = await getAdminDb().collection(COLLECTIONS.activity).orderBy("at", "desc").limit(limit).get();
  return snap.docs.map((d) => {
    const a = d.data() as ActivityDoc;
    return {
      id: d.id,
      at: a.at.toDate().toISOString(),
      actor: a.actor.name || a.actor.email,
      area: areaOf(a),
      action: a.action,
      label: a.label,
      href: a.href ?? null,
    };
  });
}
