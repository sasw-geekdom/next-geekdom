import { notFound } from "next/navigation";
import { PageHeader, AdminSection } from "@/components/admin/page-header";
import { EmailDetail, type EmailView } from "@/components/admin/email-detail";
import { CATALOG } from "@/lib/email/catalog";
import { readEmailEdits } from "@/lib/email/edits";
import { requireAdmin } from "@/lib/auth/session";
import { can } from "@/lib/auth/roles";

export const metadata = { title: "Email" };

/*
  ONE AUTOMATIC EMAIL — see it as it arrives (with any saved wording),
  send yourself a test, and (Management) edit its wording. The sample's
  `edit` (lib/email/member-templates.ts `editable()`) says which words are
  fields; the saved edits come from settings/emails.
*/
export default async function AutomaticEmailPage(props: { params: Promise<{ key: string }> }) {
  const me = await requireAdmin();
  const { key } = await props.params;
  const entry = CATALOG.find((e) => e.key === key);
  if (!entry) notFound();
  const edits = await readEmailEdits().catch(() => ({}) as Record<string, Record<string, string>>);
  const sample = entry.build();
  const saved = sample.edit ? edits[sample.edit.key] : undefined;
  const m = saved && sample.edit ? sample.edit.apply(saved) : sample;
  const email: EmailView = {
    key: entry.key,
    group: entry.group,
    title: entry.title,
    to: entry.to,
    when: entry.when,
    subject: m.subject,
    preheader: m.preheader,
    html: m.html,
    edit: sample.edit ? { defaults: sample.edit.defaults, labels: sample.edit.labels, required: sample.edit.required, tokens: sample.edit.tokens, saved: saved ?? {} } : null,
  };
  return (
    <>
      <PageHeader title="Emails" description={`${entry.group} · sent automatically`} />
      <AdminSection>
        <EmailDetail email={email} canEdit={can(me.role, "emails.manage")} />
      </AdminSection>
    </>
  );
}
