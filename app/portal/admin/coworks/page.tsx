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
  and the sidebar line in lib/portal/nav.ts together once nobody is left
  on Coworks billing. Every admin can read it; Management moves people.
*/
export default async function CoworksMovePage() {
  const me = await requireAdmin();
  const data = await coworksMove().catch(() => null);
  return (
    <>
      <PageHeader
        title="Move from Coworks"
        description="Everyone Geekdom's Stripe account still bills through Coworks, and what moving them takes. This page goes away once the list is empty."
      />
      <AdminSection>
        {!data ? (
          <p className="text-sm text-muted-foreground">Couldn&rsquo;t read Stripe just now. Try again in a minute.</p>
        ) : (
          <CoworksMoveManager data={data} management={can(me.role, "members.money")} viewOnly={stripeViewOnly()} />
        )}
      </AdminSection>
    </>
  );
}
