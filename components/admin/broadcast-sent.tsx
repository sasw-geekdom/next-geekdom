"use client";

import * as React from "react";
import { Status, type StatusKind } from "@/components/admin/admin-ui";
import { EmailFrame } from "@/components/admin/email-detail";
import { renderLetter, type Letter } from "@/lib/email/letter";
import type { EmailLogDoc } from "@/lib/firebase/collections";
import { cn } from "@/lib/utils";

/*
  A SENT EMAIL TO MEMBERS — the record: who sent it and when, the counts,
  each person's delivery (Resend's events keep it current), and the email
  itself as it went out (with a sample first name).
*/

const STATUS: Record<EmailLogDoc["status"], { kind: StatusKind; label: string }> = {
  sent: { kind: "progress", label: "Sent" },
  delayed: { kind: "todo", label: "Delayed" },
  delivered: { kind: "done", label: "Delivered" },
  bounced: { kind: "danger", label: "Bounced" },
  complained: { kind: "danger", label: "Marked as spam" },
  failed: { kind: "danger", label: "Didn't send" },
};

export function BroadcastSent({
  letter,
  sentBy,
  sentAt,
  counts,
  replyTo,
  people,
}: {
  letter: Letter;
  sentBy: string | null;
  sentAt: string | null;
  counts: { sent: number; failed: number; unsubscribed: number } | null;
  replyTo: string;
  people: { to: string; status: EmailLogDoc["status"]; redirected: boolean }[];
}) {
  const rendered = renderLetter(letter, { name: "Dana Ruiz" }, "#unsubscribe");
  const tally = people.reduce<Record<string, number>>((acc, p) => ((acc[p.status] = (acc[p.status] ?? 0) + 1), acc), {});
  const when = sentAt ? new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", month: "long", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(sentAt)) : "—";
  return (
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,30rem)_minmax(0,1fr)]">
      <div className="flex flex-col gap-6">
        <dl className="grid grid-cols-[7rem_minmax(0,1fr)] gap-x-4 gap-y-2 border border-border bg-bone-light p-5 text-sm">
          <dt className="text-muted-foreground">Sent</dt>
          <dd className="text-graphite">
            {when}
            {sentBy && <span className="text-muted-foreground"> · {sentBy}</span>}
          </dd>
          <dt className="text-muted-foreground">Went to</dt>
          <dd className="text-graphite">
            {counts?.sent ?? people.length} {counts?.sent === 1 ? "member" : "members"}
            {counts?.failed ? <span className="text-geekdom-red"> · {counts.failed} didn&rsquo;t send</span> : null}
            {counts?.unsubscribed ? <span className="text-muted-foreground"> · {counts.unsubscribed} unsubscribed, left out</span> : null}
          </dd>
          <dt className="text-muted-foreground">Delivery</dt>
          <dd className="text-graphite">
            {(["delivered", "sent", "delayed", "bounced", "complained", "failed"] as const)
              .filter((s) => tally[s])
              .map((s) => `${tally[s]} ${STATUS[s].label.toLowerCase()}`)
              .join(" · ") || "—"}
          </dd>
          <dt className="text-muted-foreground">Replies go to</dt>
          <dd className="text-graphite">{replyTo}</dd>
        </dl>
        <section className="border border-border bg-bone-light">
          <h2 className="border-b border-border px-4 py-2.5 text-[13px] font-medium text-muted-foreground">Each person</h2>
          <ul className="max-h-[28rem] overflow-y-auto" data-lenis-prevent>
            {people.map((p) => (
              <li key={p.to} className="flex items-center justify-between gap-3 border-b border-border px-4 py-2 text-sm last:border-b-0">
                <span className="min-w-0 truncate text-graphite">{p.to}</span>
                <span className={cn("shrink-0")}>
                  <Status kind={STATUS[p.status].kind}>{p.redirected ? "Test inbox" : STATUS[p.status].label}</Status>
                </span>
              </li>
            ))}
          </ul>
        </section>
        <p className="text-[13px] text-muted-foreground">&ldquo;Sent&rdquo; becomes &ldquo;Delivered&rdquo; when the person&rsquo;s mail server takes it. A bounce means the address didn&rsquo;t accept it.</p>
      </div>
      <section aria-label="The email" className="border border-border bg-bone-light xl:sticky xl:top-6">
        <div className="border-b border-border p-4">
          <p className="truncate text-sm">
            <span className="font-medium text-graphite">Geekdom</span> <span className="text-graphite">· {rendered.subject}</span>
          </p>
          <p className="truncate text-[13px] text-muted-foreground">{rendered.preheader}</p>
        </div>
        <div className="flex justify-center bg-bone p-4">
          <EmailFrame title="The email as sent" html={rendered.html} width="desktop" frameKey="sent" className="h-[680px]" />
        </div>
      </section>
    </div>
  );
}
