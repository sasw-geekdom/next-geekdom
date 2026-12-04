"use client";

import * as React from "react";
import { Switch } from "@/components/ui/switch";
import { setMyAnnouncements } from "@/lib/portal/email-pref-actions";

/** Profile → Club announcements by email. Saves when flipped, like the directory switch. */
export function AnnouncementsSwitch({ initial }: { initial: boolean }) {
  const [on, setOn] = React.useState(initial);
  const [busy, setBusy] = React.useState(false);
  const [msg, setMsg] = React.useState<string | null>(null);
  return (
    <div className="flex flex-col gap-1">
      <Switch
        checked={on}
        disabled={busy}
        label="Club announcements by email"
        onChange={async (v) => {
          setOn(v);
          setBusy(true);
          const r = await setMyAnnouncements(v);
          setBusy(false);
          if (!r.ok) setOn(!v);
          setMsg(r.message);
        }}
      />
      <p role="status" className="text-[13px] text-muted-foreground">
        {msg ?? (on ? "News and notes from the Geekdom team. Billing and sign-in emails come either way." : "Off. Billing and sign-in emails still come.")}
      </p>
    </div>
  );
}
