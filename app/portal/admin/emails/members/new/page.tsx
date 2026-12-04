import { PageHeader, AdminSection } from "@/components/admin/page-header";
import { BackToEmails } from "@/components/admin/back-to-emails";
import { BroadcastComposer } from "@/components/admin/broadcast-composer";
import { audienceMembers } from "@/lib/email/broadcasts";
import { readPerkTags } from "@/lib/perks-server";
import { requireAdmin } from "@/lib/auth/session";
import { can } from "@/lib/auth/roles";
import { CONTACT_EMAIL } from "@/lib/site";
import { tagOptions } from "@/lib/email/audience";

export const metadata = { title: "New email to members" };

export default async function NewMemberEmailPage() {
  const me = await requireAdmin();
  const [members, tags] = await Promise.all([audienceMembers(), readPerkTags().catch(() => [])]);
  return (
    <>
      <PageHeader title="New email to members" description="Each person gets their own copy. Nothing goes out until you send it." />
      <AdminSection>
        <BackToEmails />
        <BroadcastComposer
          id={null}
          draft={null}
          members={members}
          tags={tagOptions(members, tags)}
          canSend={can(me.role, "emails.manage")}
          me={{ name: me.name ?? me.email, email: me.email }}
          clubEmail={CONTACT_EMAIL}
        />
      </AdminSection>
    </>
  );
}
