"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";
import { ADMIN_LABEL } from "@/components/admin/admin-ui";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { setLaunchTaskClosed } from "@/lib/admin/launch-actions";
import type { LaunchTask } from "@/lib/admin/launch-tasks";
import { cn } from "@/lib/utils";

/* LAUNCH TASKS — temporary; see lib/admin/launch-tasks.ts. */

function Bar({ of }: { of: { done: number; total: number } }) {
  return (
    <span aria-hidden="true" className="mt-2 block h-1 bg-border">
      <span className="block h-1 bg-graphite" style={{ width: `${of.total ? Math.round((of.done / of.total) * 100) : 100}%` }} />
    </span>
  );
}

export function LaunchTaskWaiting({ text }: { text: string }) {
  return (
    <li role="status" className="border-t border-border px-5 py-5 text-sm text-muted-foreground first:border-t-0">
      {text}
    </li>
  );
}

export function LaunchTaskRow({ n, task: t, canClose }: { n: number; task: LaunchTask; canClose: boolean }) {
  const [asking, setAsking] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [pending, startTransition] = React.useTransition();
  const set = (closed: boolean) =>
    startTransition(async () => {
      const r = await setLaunchTaskClosed(t.id, closed).catch(() => ({ ok: false, message: "Couldn't save that. Try again." }));
      setError(r.ok ? null : r.message);
      if (r.ok) setAsking(false);
    });
  return (
    <li className="flex gap-4 border-t border-border px-5 py-5 first:border-t-0">
      <span
        aria-hidden="true"
        className={cn("mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center border text-xs tabular-nums", t.done ? "border-graphite bg-graphite text-bone" : "border-border text-muted-foreground")}
      >
        {t.done ? <Check className="h-3.5 w-3.5" strokeWidth={2.2} /> : n}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4">
          <h2 className={cn("text-base font-medium", t.done ? "text-muted-foreground" : "text-graphite")}>
            {t.title}
            {t.done && <span className="sr-only"> (done)</span>}
          </h2>
          <span className="text-sm tabular-nums text-graphite">{t.of?.total ? `${t.of.done} of ${t.of.total}` : t.left ? `${t.left} left` : ""}</span>
        </div>
        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{t.closed ? `Closed by ${t.closed.by}. ${t.detail}` : t.detail}</p>
        {t.of && !t.done && <Bar of={t.of} />}
        <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm empty:hidden">
          {!t.done && (
            <Link href={t.href} className="inline-flex items-center gap-1.5 font-medium text-graphite underline decoration-clay decoration-1 underline-offset-2">
              {t.cta}
              <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.8} />
            </Link>
          )}
          {canClose && !t.done && (
            <button type="button" onClick={() => setAsking(true)} className="text-muted-foreground underline decoration-border underline-offset-2 hover:text-graphite">
              Close this task…
            </button>
          )}
          {canClose && t.closed && Boolean(t.left) && (
            <button type="button" disabled={pending} onClick={() => set(false)} className="text-muted-foreground underline decoration-border underline-offset-2 hover:text-graphite">
              {pending ? "Opening…" : "Open it again"}
            </button>
          )}
        </div>
        {error && !asking && (
          <p role="alert" className="mt-2 text-sm text-geekdom-red">
            {error}
          </p>
        )}
      </div>
      {canClose && (
      <ConfirmDialog
        open={asking}
        title="Close this task?"
        details={[["Task", t.title], ["Still left", `${t.left ?? 0}`]]}
        confirmLabel="Close it"
        pendingLabel="Closing…"
        keepLabel="Leave it open"
        pending={pending}
        error={error}
        onConfirm={() => set(true)}
        onClose={() => setAsking(false)}
      >
        Use this when it&rsquo;s done enough. It comes off the list; no member is changed or emailed, and you can open it again.
      </ConfirmDialog>
      )}
    </li>
  );
}

/** The Overview's panel: the same four, a glance each. Nothing once they're done. */
export function LaunchPanel({ tasks }: { tasks: LaunchTask[] }) {
  const left = tasks.filter((t) => !t.done).length;
  if (!left) return null;
  return (
    <section aria-labelledby="launch" className="mt-4 border border-border bg-bone-light">
      <h2 id="launch" className={cn(ADMIN_LABEL, "flex items-baseline justify-between gap-4 border-b border-border px-5 py-3 text-muted-foreground")}>
        <span>Launch tasks · {left} left</span>
        <Link href="/portal/admin/launch" className="inline-flex items-center gap-1.5 text-graphite underline decoration-clay decoration-1 underline-offset-2">
          See them
          <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.8} />
        </Link>
      </h2>
      <ul className="grid sm:grid-cols-2 lg:grid-cols-4">
        {tasks.map((t, i) => (
          <li key={t.id} className={cn("border-border", i > 0 && "border-t sm:border-t-0", i % 2 === 1 && "sm:border-l", i >= 2 && "sm:border-t lg:border-t-0", i > 0 && "lg:border-l")}>
            <Link href={t.done ? "/portal/admin/launch" : t.href} className="block h-full px-5 py-3 hover:bg-bone">
              <span className="block text-[13px] text-muted-foreground">{t.title}</span>
              <span className="mt-0.5 block text-xl tabular-nums text-graphite">
                {t.done ? "Done" : t.of ? t.of.done : t.left}
                {!t.done && <span className="ml-1.5 text-[13px] text-muted-foreground">{t.of ? `of ${t.of.total}` : "left"}</span>}
              </span>
              {t.of && !t.done && <Bar of={t.of} />}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
