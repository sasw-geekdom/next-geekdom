"use client";

import * as React from "react";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { Combobox } from "@/components/ui/combobox";
import { cn } from "@/lib/utils";
import { addMailboxAction, oneOffInvoiceAction, previewMailbox, previewOneOffInvoice, removeMailboxAction, type InvoicePreview, type MailboxPreview } from "@/lib/admin/stripe-actions";

/*
  THE MEMBER SLIDE-OUT'S EXTRA BILLING (lib/stripe/extras.ts), Management
  only — Staff see the mailbox as a fact, nothing to press:

    · Mailbox   $50/month. Adding charges the rest of this month now, then
                it rides every monthly bill. A teammate's goes to the
                team's owner.
    · Invoice   a one-off, card only: lines and amounts, then charge their
                card on file now, or send it to pay in the portal.

  Each says what will happen before it happens, in one line, and reports
  what did — the same pattern as Start Club billing above it.

  REVIEW FIRST, AND VISIBLE BEFORE LAUNCH (Jesse, December 2026): an invoice
  goes through a review — who pays, the card, the due date, the lines, and
  the email exactly as they'll get it — before the button that moves money,
  which names what it does ("Charge $1,200 to Visa •••• 4242"). On a copy
  where billing is VIEW-ONLY (staging, until launch) Management still sees
  both controls and the whole review; only the final step is off, and says
  it's available on the live site.
*/

const LIVE_ONLY = "Available on the live site, once Club billing moves from Coworks.";

const fmt = (cents: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: cents % 100 ? 2 : 0 }).format(cents / 100);
const longDate = (iso: string) => new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", month: "short", day: "numeric", year: "numeric" }).format(new Date(iso));

export function MailboxControl({
  memberId,
  mailbox,
  canAct,
  viewOnly = false,
  showFact = true,
  onChanged,
}: {
  memberId: string;
  mailbox: { since: string; separate: boolean } | null;
  /** Show "None" / "$50/month · since …" — off when the Billing box shows it as a row and this sits in its actions strip. */
  showFact?: boolean;
  /** The owner's name, for a teammate — kept for callers; the review names the payer itself. */
  teammateOf?: string | null;
  /** Management. */
  canAct: boolean;
  /** Billing is view-only on this copy: the review shows, the last step doesn't act. */
  viewOnly?: boolean;
  onChanged: () => void;
}) {
  const [removing, setRemoving] = React.useState(false);
  const [review, setReview] = React.useState<MailboxPreview | null>(null);
  const [msg, setMsg] = React.useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = React.useTransition();

  function run(fn: () => Promise<{ ok: boolean; message: string }>) {
    setMsg(null);
    startTransition(async () => {
      const res = await fn();
      setMsg({ ok: res.ok, text: res.message });
      if (res.ok) {
        setRemoving(false);
        setReview(null);
        onChanged();
      }
    });
  }

  function toReview() {
    setMsg(null);
    startTransition(async () => {
      const res = await previewMailbox(memberId);
      if (res.ok) setReview(res.preview);
      else setMsg({ ok: false, text: res.message });
    });
  }

  return (
    <div className="flex flex-col gap-2">
      {showFact && mailbox ? (
        <span>
          {fmt(5000)}/month · since {longDate(mailbox.since)}
          {mailbox.separate && <span className="block text-[13px] text-muted-foreground">Billed on its own (their membership isn&rsquo;t billing).</span>}
        </span>
      ) : showFact ? (
        <span className="text-muted-foreground">None</span>
      ) : null}

      {/* ADD → a REVIEW first (what's charged today, then monthly, on which card, the receipt), then one button. */}
      {canAct && !mailbox && !review && (
        <button type="button" disabled={pending} onClick={toReview} className="self-start text-sm text-graphite underline decoration-clay decoration-1 underline-offset-2">
          {pending ? "Preparing…" : `Add a mailbox — ${fmt(5000)}/month…`}
        </button>
      )}
      {review && (
        <div className="flex flex-col gap-3 border border-border bg-bone p-3">
          <p className="text-sm font-medium text-graphite">Review: a mailbox for {review.name}</p>
          <dl className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-sm">
            <dt className="text-muted-foreground">Billed to</dt>
            <dd className="text-graphite">
              {review.payer}
              {review.teammateOf && <span className="text-muted-foreground"> · pays for their team</span>}
              <span className="block text-[13px] text-muted-foreground">{review.card ?? "No card on file"}</span>
            </dd>
            <dt className="text-muted-foreground">Today</dt>
            <dd className="text-graphite">
              {review.today}
              <span className="text-muted-foreground"> · {review.periodLabel ? `the rest of this month (${review.periodLabel})` : "the first month"}</span>
            </dd>
            <dt className="text-muted-foreground">After that</dt>
            <dd className="text-graphite">
              {review.then}
              {review.separateWhy && <span className="block text-[13px] text-muted-foreground">{review.separateWhy}</span>}
            </dd>
          </dl>
          <div className="flex flex-col gap-1.5">
            <p className="text-[13px] text-muted-foreground">
              They get this receipt · <span className="text-graphite">{review.mail.subject}</span>
            </p>
            {/* The real email, as rendered — sandboxed, nothing in it runs. */}
            <iframe title="The receipt they'll get" srcDoc={review.mail.html} sandbox="" className="h-[24rem] w-full border border-border bg-white" />
          </div>
          {review.blocked && <p className="border border-dashed border-border px-3 py-2 text-[13px] text-muted-foreground">{review.blocked}</p>}
          <div className="flex flex-wrap items-center gap-3 border-t border-border pt-3">
            <Button type="button" variant="ink" size="sm" disabled={pending || !review.ready} onClick={() => run(() => addMailboxAction(memberId))}>
              {pending ? "Adding…" : `Add mailbox · charge ${review.today}${review.card ? ` to ${review.card}` : ""}`}
            </Button>
            <button type="button" onClick={() => setReview(null)} className="text-sm text-muted-foreground underline underline-offset-2">
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* REMOVE moves no money (no refund) — one confirming line is enough. */}
      {canAct && mailbox && !removing && (
        <button
          type="button"
          disabled={viewOnly}
          onClick={() => {
            setMsg(null);
            setRemoving(true);
          }}
          className="self-start text-sm text-graphite underline decoration-clay decoration-1 underline-offset-2 disabled:text-muted-foreground disabled:no-underline"
        >
          {viewOnly ? `Remove mailbox · ${LIVE_ONLY}` : "Remove mailbox…"}
        </button>
      )}
      {removing && (
        <div className="flex flex-col gap-3 border border-border bg-bone p-3">
          <p className="text-[13px] text-muted-foreground">It stops today and isn&rsquo;t billed again. The current month isn&rsquo;t refunded.</p>
          <div className="flex items-center gap-3">
            <Button type="button" variant="ink" size="sm" disabled={pending} onClick={() => run(() => removeMailboxAction(memberId))}>
              {pending ? "Saving…" : "Remove mailbox"}
            </Button>
            <button type="button" onClick={() => setRemoving(false)} className="text-sm text-muted-foreground underline underline-offset-2">
              Cancel
            </button>
          </div>
        </div>
      )}
      {msg && (
        <p role={msg.ok ? "status" : "alert"} className={cn("text-[13px]", msg.ok ? "text-graphite" : "text-geekdom-red")}>
          {msg.text}
        </p>
      )}
    </div>
  );
}

const DUE = [
  { value: "7", label: "Due in 7 days" },
  { value: "14", label: "Due in 14 days" },
  { value: "30", label: "Due in 30 days" },
];

export function InvoiceComposer({
  memberId,
  payerName,
  viewOnly = false,
  onChanged,
}: {
  memberId: string;
  payerName: string | null;
  /** Billing is view-only on this copy: the form and the review work, the final step doesn't. */
  viewOnly?: boolean;
  onChanged: () => void;
}) {
  const [open, setOpen] = React.useState(false);
  const [lines, setLines] = React.useState([{ description: "", amount: "" }]);
  const [mode, setMode] = React.useState<"charge" | "send">("charge");
  const [due, setDue] = React.useState("7");
  const [review, setReview] = React.useState<InvoicePreview | null>(null);
  const [msg, setMsg] = React.useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = React.useTransition();

  const cents = (a: string) => Math.round(Number(a.replace(/[$,\s]/g, "")) * 100);
  const total = lines.reduce((sum, l) => sum + (Number.isFinite(cents(l.amount)) ? cents(l.amount) : 0), 0);
  const input = () => ({ lines: lines.map((l) => ({ description: l.description.trim(), cents: cents(l.amount) })), mode, dueDays: Number(due) });

  function toReview() {
    setMsg(null);
    const bad = lines.find((l) => l.description.trim().length < 2 || !(cents(l.amount) >= 50));
    if (bad) return setMsg({ ok: false, text: "Each line needs a description and an amount (at least $0.50)." });
    startTransition(async () => {
      const res = await previewOneOffInvoice(memberId, input());
      if (res.ok) setReview(res.preview);
      else setMsg({ ok: false, text: res.message });
    });
  }

  function complete() {
    setMsg(null);
    startTransition(async () => {
      const res = await oneOffInvoiceAction(memberId, { ...input(), attempt: review?.attempt });
      setMsg({ ok: res.ok, text: res.message });
      if (res.ok) {
        setOpen(false);
        setReview(null);
        setLines([{ description: "", amount: "" }]);
        onChanged();
      }
    });
  }

  if (!open)
    return (
      <div className="flex flex-col gap-2">
        <button
          type="button"
          onClick={() => {
            setMsg(null);
            setOpen(true);
          }}
          className="self-start text-sm text-graphite underline decoration-clay decoration-1 underline-offset-2"
        >
          New invoice…
        </button>
        {msg && (
          <p role={msg.ok ? "status" : "alert"} className={cn("text-[13px]", msg.ok ? "text-graphite" : "text-geekdom-red")}>
            {msg.text}
          </p>
        )}
      </div>
    );

  // ── THE REVIEW: what will happen, and the email they'll get ──
  if (review)
    return (
      <div className="flex flex-col gap-3 border border-border bg-bone p-3">
        <p className="text-sm font-medium text-graphite">Review the invoice</p>
        <dl className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-sm">
          <dt className="text-muted-foreground">{mode === "charge" ? "Charged to" : "Sent to"}</dt>
          <dd className="text-graphite">
            {review.payer}
            {review.teammateOf && <span className="text-muted-foreground"> · pays for their team</span>}
            <span className="block text-[13px] text-muted-foreground">
              {mode === "charge" ? (review.card ?? "No card on file") : `${review.email} · due ${review.due} · paid by card in the portal`}
            </span>
          </dd>
        </dl>
        <table className="w-full border-y border-border text-sm">
          <tbody>
            {review.lines.map(([d, a], i) => (
              <tr key={i} className="border-b border-border last:border-b-0">
                <td className="py-1.5 pr-3 text-graphite">{d}</td>
                <td className="py-1.5 text-right tabular-nums text-graphite">{a}</td>
              </tr>
            ))}
            <tr className="border-t border-border">
              <td className="py-1.5 pr-3 font-medium text-graphite">Total</td>
              <td className="py-1.5 text-right font-medium tabular-nums text-graphite">{review.total}</td>
            </tr>
          </tbody>
        </table>
        <div className="flex flex-col gap-1.5">
          <p className="text-[13px] text-muted-foreground">
            {mode === "charge" ? "After the charge they get this receipt" : "They get this email"} · <span className="text-graphite">{review.mail.subject}</span>
          </p>
          {/* The real email, as rendered — sandboxed, nothing in it runs. */}
          <iframe title="The email they'll get" srcDoc={review.mail.html} sandbox="" className="h-[26rem] w-full border border-border bg-white" />
        </div>
        {review.blocked && <p className="border border-dashed border-border px-3 py-2 text-[13px] text-muted-foreground">{review.blocked}</p>}
        <div className="flex flex-wrap items-center gap-3 border-t border-border pt-3">
          <Button type="button" variant="ink" size="sm" disabled={pending || !review.ready} onClick={complete}>
            {pending
              ? "Working…"
              : mode === "charge"
                ? `Charge ${review.total}${review.card ? ` to ${review.card}` : ""}`
                : `Email the ${review.total} invoice to ${review.payer.split(" ")[0]}`}
          </Button>
          <button type="button" onClick={() => setReview(null)} className="text-sm text-muted-foreground underline underline-offset-2">
            Back to edit
          </button>
        </div>
        {msg && (
          <p role={msg.ok ? "status" : "alert"} className={cn("text-[13px]", msg.ok ? "text-graphite" : "text-geekdom-red")}>
            {msg.text}
          </p>
        )}
      </div>
    );

  // ── THE FORM: what it's for, how they pay, then ONE button — Review ──
  const step = "text-[13px] font-medium text-graphite";
  return (
    <div className="flex flex-col gap-4 border border-border bg-bone p-3">
      <p className="text-sm font-medium text-graphite">
        New invoice
        <span className="font-normal text-muted-foreground">
          {" "}
          · a one-off charge, card only{payerName ? ` · billed to ${payerName}, who pays for the team` : ""}
        </span>
      </p>

      <fieldset className="flex flex-col gap-2">
        <legend className={step}>What it&rsquo;s for</legend>
        {lines.map((l, i) => (
          <div key={i} className="mt-2 grid grid-cols-[minmax(0,1fr)_6.5rem_2rem] gap-2 first-of-type:mt-2">
            <Input
              aria-label={`Line ${i + 1} — what it's for`}
              placeholder="Event space · December 12"
              value={l.description}
              maxLength={200}
              onChange={(e) => setLines((ls) => ls.map((x, j) => (j === i ? { ...x, description: e.target.value } : x)))}
              className="h-9"
            />
            <Input
              aria-label={`Line ${i + 1} — amount in dollars`}
              placeholder="$0"
              inputMode="decimal"
              value={l.amount}
              onChange={(e) => setLines((ls) => ls.map((x, j) => (j === i ? { ...x, amount: e.target.value.replace(/[^\d.,$]/g, "") } : x)))}
              className="h-9 tabular-nums"
            />
            {lines.length > 1 ? (
              <button type="button" aria-label={`Remove line ${i + 1}`} onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))} className="inline-flex h-9 w-8 items-center justify-center text-muted-foreground hover:text-graphite">
                <X className="h-4 w-4" strokeWidth={1.7} />
              </button>
            ) : (
              <span />
            )}
          </div>
        ))}
        <div className="flex items-center justify-between gap-3">
          {lines.length < 10 ? (
            <button type="button" onClick={() => setLines((ls) => [...ls, { description: "", amount: "" }])} className="inline-flex items-center gap-1.5 text-[13px] text-graphite">
              <Plus className="h-3.5 w-3.5" strokeWidth={1.8} />
              Add a line
            </button>
          ) : (
            <span />
          )}
          <span className="pr-10 text-sm tabular-nums text-graphite">Total {fmt(total)}</span>
        </div>
      </fieldset>

      {/* Two CHOICES, not buttons — nothing happens until the review's last step. */}
      <fieldset className="flex flex-col gap-1">
        <legend className={step}>How they pay</legend>
        {(
          [
            ["charge", "Charge the card on file", "After you review it and confirm."],
            ["send", "Email an invoice to pay in the portal", "They pay by card with Pay now."],
          ] as const
        ).map(([v, title, hint]) => (
          <label key={v} className="mt-1 flex cursor-pointer items-start gap-2.5 py-1">
            <input type="radio" name={`invoice-mode-${memberId}`} value={v} checked={mode === v} onChange={() => setMode(v)} className="sr-only" />
            <span aria-hidden="true" className={cn("mt-1 h-3 w-3 shrink-0 border", mode === v ? "border-graphite bg-graphite" : "border-muted-foreground bg-bone-light")} />
            <span className="text-sm text-graphite">
              {title}
              <span className="block text-[13px] text-muted-foreground">{hint}</span>
            </span>
          </label>
        ))}
        {mode === "send" && (
          <div className="ml-5 mt-1">
            <Combobox name="due" label="When it's due" options={DUE} value={due} onChange={setDue} searchable={false} className="w-44" />
          </div>
        )}
      </fieldset>

      <div className="flex flex-wrap items-center gap-3 border-t border-border pt-3">
        <Button type="button" variant="ink" size="sm" disabled={pending || total < 50} onClick={toReview}>
          {pending ? "Preparing…" : "Review invoice →"}
        </Button>
        <button type="button" onClick={() => setOpen(false)} className="text-sm text-muted-foreground underline underline-offset-2">
          Cancel
        </button>
        <span className="text-[13px] text-muted-foreground">Nothing is charged or sent yet.</span>
      </div>
      {viewOnly && <p className="text-[13px] text-muted-foreground">You can fill it in and review it here. {LIVE_ONLY}</p>}
      {msg && (
        <p role="alert" className="text-[13px] text-geekdom-red">
          {msg.text}
        </p>
      )}
    </div>
  );
}
