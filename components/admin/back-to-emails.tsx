import Link from "next/link";
import { ArrowLeft } from "lucide-react";

/** "← All emails", above every page inside Settings → Emails. */
export function BackToEmails() {
  return (
    <Link href="/portal/admin/emails" className="mb-6 inline-flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-graphite">
      <ArrowLeft aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.8} />
      All emails
    </Link>
  );
}
