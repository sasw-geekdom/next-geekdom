import { notFound } from "next/navigation";
import { PageHeader, AdminSection } from "@/components/admin/page-header";
import { BackToEmails } from "@/components/admin/back-to-emails";
import { BroadcastComposer } from "@/components/admin/broadcast-composer";
import { BroadcastSent } from "@/components/admin/broadcast-sent";
import { audienceMembers } from "@/lib/email/broadcasts";
import { readPerkTags } from "@/lib/perks-server";
import { requireAdmin } from "@/lib/auth/session";
import { can } from "@/lib/auth/roles";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS, type BroadcastDoc, type EmailLogDoc } from "@/lib/firebase/collections";
import { CONTACT_EMAIL } from "@/lib/site";
import { tagOptions } from "@/lib/email/audience";

export const metadata = { title: "Email to members" };

/*
  ONE EMAIL TO MEMBERS: a DRAFT opens in the composer; a SENT one is the
  record — what it said, who sent it, and each person's delivery (from the
  email log, which Resend's delivery events keep current).
*/
export default async function MemberEmailPage(props: { params: Promise<{ id: string }> }) {
  const me = await requireAdmin();
  const { id } = await props.params;
  const db = getAdminDb();
  const snap = await db.collection(COLLECTIONS.broadcasts).doc(id).get();
  if (!snap.exists) notFound();
  const b = snap.data() as BroadcastDoc;

  if (b.status !== "draft") {
    const log = await db.collection(COLLECTIONS.emailLog).where("broadcastId", "==", id).get();
    const people = log.docs
      .map((d) => d.data() as EmailLogDoc)
      .map((e) => ({ to: e.to, status: e.status, redirected: Boolean(e.redirected) }))
      .sort((x, y) => x.to.localeCompare(y.to));
    return (
      <>
        <PageHeader title={b.subject} description={b.status === "sending" ? "Sending now." : "Sent to members."} />
        <AdminSection>
          <BackToEmails />
          <BroadcastSent
            letter={{ subject: b.subject, preheader: b.preheader, look: b.look, body: b.body, button: b.button }}
            sentBy={b.sentBy ? b.sentBy.name || b.sentBy.email : null}
            sentAt={b.sentAt ? b.sentAt.toDate().toISOString() : null}
            counts={b.counts ?? null}
            replyTo={b.replyTo === "sender" ? (b.sentBy?.email ?? "the sender") : CONTACT_EMAIL}
            people={people}
          />
        </AdminSection>
      </>
    );
  }

  const [members, tags] = await Promise.all([audienceMembers(), readPerkTags().catch(() => [])]);
  return (
    <>
      <PageHeader title="Email to members" description={`Draft · started by ${b.createdBy.name || b.createdBy.email}. Nothing goes out until it's sent.`} />
      <AdminSection>
        <BackToEmails />
        <BroadcastComposer
          id={id}
          draft={{ subject: b.subject, preheader: b.preheader, look: b.look, body: b.body, button: b.button, audience: b.audience, replyTo: b.replyTo }}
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
