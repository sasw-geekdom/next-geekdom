import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { ARROW, Eyebrow, HEADING, LINK_ARROW, Section } from "@/components/site/section";
import { UnsubscribeButton } from "@/components/site/unsubscribe-button";
import { unsubscribeValid } from "@/lib/email/broadcasts";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Unsubscribe", robots: { index: false, follow: false } };

/*
  THE UNSUBSCRIBE LINK in a member email staff sent (Settings → Emails →
  New email). It ASKS before it acts: mail filters open every link in an
  email to check it, and a page that unsubscribed on open would unsubscribe
  people who never clicked. (Mail apps' own "Unsubscribe" buttons post to
  /api/email/unsubscribe and need no page.) The link is signed per member.
  /apply's shape: eyebrow, Section-H1, one paragraph, one action.
*/
export default async function UnsubscribePage(props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { m, t } = await props.searchParams;
  const memberId = typeof m === "string" ? m : "";
  const token = typeof t === "string" ? t : "";
  const valid = Boolean(memberId && token && unsubscribeValid(memberId, token));

  return (
    <Section tone="bone" className="sm:py-32">
      <header className="max-w-3xl">
        <Eyebrow>Email</Eyebrow>
        <h1 className={cn("mt-4", HEADING.heading, "text-graphite")}>{valid ? "Stop Club announcements?" : "That link is out of date."}</h1>
        <p className="mt-6 max-w-lg text-lg leading-relaxed text-muted-foreground">
          {valid
            ? "You'll stop getting the emails the Geekdom team writes to members. Emails about your billing, signing in, the Terms of Membership and your room bookings still come."
            : "You can turn Club announcements off — or back on — at Profile in the member portal."}
        </p>
      </header>
      <div className="mt-8">
        {valid ? (
          <UnsubscribeButton memberId={memberId} token={token} />
        ) : (
          <Link href="/portal/profile" className={LINK_ARROW}>
            Open your profile
            <ArrowRight aria-hidden="true" className={ARROW.internal} />
          </Link>
        )}
      </div>
    </Section>
  );
}
