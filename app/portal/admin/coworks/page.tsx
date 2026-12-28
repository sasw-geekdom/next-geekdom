import { Suspense } from "react";
import { PageHeader, AdminSection } from "@/components/admin/page-header";
import { CoworksMoveManager } from "@/components/admin/coworks-move";
import { coworksMove } from "@/lib/admin/coworks-move";
import { requireAdmin } from "@/lib/auth/session";
import { can } from "@/lib/auth/roles";
import { stripeViewOnly } from "@/lib/stripe/server";

export const metadata = { title: "Move from Coworks" };
// Move all runs one move after another on Stripe — give it room.
export const maxDuration = 120;

/*
  MOVE FROM COWORKS — TEMPORARY (December 2026). Delete this folder, its
  component (components/admin/coworks-move.tsx), lib/admin/coworks-move.ts
  and its place in Launch tasks (lib/admin/launch-tasks.ts) together once nobody is left
  on Coworks billing. Every admin can read it; Management moves people.

  OPENS AT ONCE, then fills in: the lists are read live from Stripe, which
  takes a few seconds, and without this a click looked like it did nothing.
*/
export default async function CoworksMovePage() {
  const me = await requireAdmin();
  return (
    <>
      <PageHeader
        title="Move from Coworks"
        description="Everyone Geekdom's Stripe account still bills through Coworks, and what moving them takes. This page goes away once the list is empty."
      />
      <AdminSection>
        <Suspense
          fallback={
            <p role="status" className="border border-dashed border-border px-4 py-3 text-sm text-muted-foreground">
              Reading everyone&rsquo;s billing from Stripe… this takes a few seconds.
            </p>
          }
        >
          <Lists management={can(me.role, "members.money")} />
        </Suspense>
      </AdminSection>
    </>
  );
}

async function Lists({ management }: { management: boolean }) {
  const data = await coworksMove().catch((e) => {
    console.error("[coworks] couldn't read billing", e);
    return null;
  });
  if (!data) return <p className="text-sm text-muted-foreground">Couldn&rsquo;t read Stripe just now. Try again in a minute.</p>;
  return <CoworksMoveManager data={data} management={management} viewOnly={stripeViewOnly()} />;
}
