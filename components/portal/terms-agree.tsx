"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { acceptTerms } from "@/lib/portal/terms-actions";

/** "I agree" on /portal/terms — records it (lib/portal/terms-actions.ts), then on into the portal. */
export function TermsAgree() {
  const router = useRouter();
  const [pending, startTransition] = React.useTransition();
  const [error, setError] = React.useState<string | null>(null);
  return (
    <div className="flex flex-col gap-2">
      <Button
        type="button"
        variant="ink"
        className="self-start"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            setError(null);
            const res = await acceptTerms();
            if (res.ok) router.push("/portal");
            else setError(res.message);
          })
        }
      >
        {pending ? "Saving…" : "I agree to the Terms of Membership"}
      </Button>
      {error && (
        <p role="alert" className="text-sm text-geekdom-red">
          {error}
        </p>
      )}
    </div>
  );
}
