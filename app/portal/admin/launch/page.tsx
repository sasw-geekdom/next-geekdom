import { Suspense } from "react";
import { PageHeader, AdminSection } from "@/components/admin/page-header";
import { LaunchTaskRow, LaunchTaskWaiting } from "@/components/admin/launch-tasks";
import { billingTasks, CLOSABLE, peopleTasks } from "@/lib/admin/launch-tasks";
import { requireAdmin } from "@/lib/auth/session";
import { can } from "@/lib/auth/roles";

export const metadata = { title: "Launch tasks" };

/*
  LAUNCH TASKS — TEMPORARY (lib/admin/launch-tasks.ts says what to delete).
  Four jobs in the order they're worked, each with its count and ONE button.
  Read fresh here; the billing two come from Stripe, so they fill in a few
  seconds after the page opens.
*/
export default async function LaunchPage() {
  const me = await requireAdmin();
  const manage = can(me.role, "members.money");
  return (
    <>
      <PageHeader title="Launch tasks" description="The one-time jobs left from the move to the new site. This page goes away when they're done." />
      <AdminSection>
        <ol className="max-w-3xl border border-border bg-bone-light">
          <Suspense fallback={<LaunchTaskWaiting text="Counting members…" />}>
            <People manage={manage} />
          </Suspense>
          <Suspense fallback={<LaunchTaskWaiting text="Reading billing from Stripe…" />}>
            <Billing />
          </Suspense>
        </ol>
      </AdminSection>
    </>
  );
}

async function People({ manage }: { manage: boolean }) {
  return (await peopleTasks()).map((t, i) => <LaunchTaskRow key={t.id} n={i + 1} task={t} canClose={manage && CLOSABLE.includes(t.id)} />);
}
async function Billing() {
  return (await billingTasks()).map((t, i) => <LaunchTaskRow key={t.id} n={i + 3} task={t} canClose={false} />);
}
