"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";

export interface Decision<K extends string> {
  key: K;
  label: string;
  /** Exactly what it does, shown before anything is sent. */
  hint: string;
  /** The button that does it: "Approve and email them". */
  confirm: string;
  primary?: boolean;
}

/**
 * YES OR NO, side by side — an application's and a request's. Both email
 * someone, so picking one says what it does and asks once more, with the
 * cursor on Cancel so a second Enter can't send it.
 */
export function DecisionButtons<K extends string>({ choices, busy, onDecide, note }: { choices: Decision<K>[]; busy: boolean; onDecide: (key: K) => void; note: string }) {
  const [picked, setPicked] = React.useState<K | null>(null);
  const choice = choices.find((c) => c.key === picked);

  if (choice) {
    return (
      <>
        <p role="status" className="mt-3 text-sm leading-relaxed text-graphite">{choice.hint}</p>
        <div className="mt-3 flex items-center gap-4">
          <Button variant="ink" size="sm" disabled={busy} onClick={() => onDecide(choice.key)}>
            {busy ? "Working…" : choice.confirm}
          </Button>
          <button type="button" autoFocus disabled={busy} onClick={() => setPicked(null)} className="text-sm text-muted-foreground underline underline-offset-2">
            Cancel
          </button>
        </div>
      </>
    );
  }
  return (
    <>
      <div className="mt-3 grid grid-cols-2 gap-3">
        {choices.map((c) => (
          <Button key={c.key} variant={c.primary ? "ink" : "outline"} size="sm" disabled={busy} onClick={() => setPicked(c.key)} className="justify-center">
            {c.label}
          </Button>
        ))}
      </div>
      <p className="mt-1.5 text-xs text-muted-foreground">{note}</p>
    </>
  );
}
