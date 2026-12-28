"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ARROW, LINK_ARROW } from "@/components/site/section";
import { unsubscribeWithLink } from "@/lib/portal/email-pref-actions";

export function UnsubscribeButton({ memberId, token }: { memberId: string; token: string }) {
  const [state, setState] = React.useState<"idle" | "done" | "failed">("idle");
  const [pending, startTransition] = React.useTransition();
  if (state === "done") {
    return (
      <div className="flex flex-col items-start gap-4">
        <p role="status" className="text-lg text-graphite">
          Done. No more Club announcements.
        </p>
        <Link href="/portal/profile" className={LINK_ARROW}>
          Changed your mind? Turn them back on at Profile
          <ArrowRight aria-hidden="true" className={ARROW.internal} />
        </Link>
      </div>
    );
  }
  return (
    <div className="flex flex-col items-start gap-3">
      <Button type="button" variant="ink" disabled={pending} onClick={() => startTransition(async () => setState((await unsubscribeWithLink(memberId, token)).ok ? "done" : "failed"))}>
        {pending ? "Unsubscribing…" : "Unsubscribe"}
      </Button>
      {state === "failed" && (
        <p role="alert" className="text-sm text-geekdom-red">
          That didn&rsquo;t work. Turn them off at Profile in the member portal instead.
        </p>
      )}
    </div>
  );
}
