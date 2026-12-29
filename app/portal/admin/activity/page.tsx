import { listActivity, AREA_LABELS, type ActivityArea } from "@/lib/admin/activity";
import { ActivityLog } from "@/components/admin/activity-list";
import { PageHeader, AdminSection } from "@/components/admin/page-header";

export const metadata = { title: "Activity log" };

const LIMIT = 300;
// EVERY AREA, always, in the sidebar's order — not only those with entries
// (Club applications and Rooms were missing until someone acted there).
const AREAS: ActivityArea[] = ["applications", "team-enterprise", "event-requests", "studio-partners", "members", "rooms", "member-resources", "site-copy", "events", "field-notes", "portfolio", "photo-wall", "terms", "emails", "team", "perks"];

/**
 * WHO CHANGED WHAT — the admin's edit history, newest first. The last 300
 * changes, filtered in the browser, so the query needs no composite index
 * (lib/admin/activity.ts). `?area=field-notes` opens it on one section.
 */
export default async function AdminActivityPage(props: PageProps<"/portal/admin/activity">) {
  const { area } = await props.searchParams;
  const pick = typeof area === "string" && (AREAS as string[]).includes(area) ? area : "all";
  const entries = await listActivity(LIMIT).catch(() => []);

  return (
    <>
      <PageHeader title="Activity log" description="Every change made in the admin, and who made it." />
      <AdminSection>
        <ActivityLog entries={entries} areas={AREAS.map((a) => ({ value: a, label: AREA_LABELS[a] }))} initialArea={pick} limit={LIMIT} />
      </AdminSection>
    </>
  );
}
