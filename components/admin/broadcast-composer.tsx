"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Search, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { Field, Input } from "@/components/ui/field";
import { Combobox } from "@/components/ui/combobox";
import { RichEditor } from "@/components/admin/rich-editor";
import { ADMIN_LABEL } from "@/components/admin/admin-ui";
import { EmailFrame } from "@/components/admin/email-detail";
import { cn } from "@/lib/utils";
import { AUDIENCE_LABELS, describeAudience, pick, type Audience, type AudienceKind, type AudienceMember } from "@/lib/email/audience";
import { bodyIsEmpty, parseBody, renderLetter } from "@/lib/email/letter";
import { deleteBroadcast, saveBroadcast, sendBroadcast, sendBroadcastTest, type BroadcastInput } from "@/lib/admin/broadcast-actions";
import { EMPTY_DOC } from "@/lib/field-notes/schemas";
import type { RichDoc } from "@/lib/field-notes/types";

/*
  WRITING TO MEMBERS (Settings → Emails → New email; December 2026).

  Left, top to bottom, the order you'd write it: the LOOK (Geekdom's shell,
  or a plain letter), subject and inbox line, the message (the admin's
  rich-text editor; {first name} greets each person), an optional button,
  WHO GETS IT (the filters from Members and Invitations, then untick
  anyone), and where replies go. Right: the email as the first person on
  the list will see it, redrawn as you type — the same renderer the server
  sends with.

  Every admin can save a draft and send a test to themselves. "Review and
  send" is Management's: a last look — how many, who's skipped for having
  unsubscribed, where replies go — then one button that names the act.
  The server works out the recipients again when it sends.
*/

export interface DraftValues {
  subject: string;
  preheader: string;
  look: "branded" | "plain";
  body: string;
  button: { label: string; href: string } | null;
  audience: Audience;
  replyTo: "club" | "sender";
}

type Result = { ok: boolean; message: string; fieldErrors?: Record<string, string> };

const KINDS: AudienceKind[] = ["all", "plan", "tag", "never-signed-in", "not-finished", "people"];
const PLANS = [
  { value: "solo", label: "Solo" },
  { value: "team", label: "Team" },
  { value: "enterprise", label: "Enterprise" },
];

export function BroadcastComposer({
  id,
  draft,
  members,
  tags,
  canSend,
  me,
  clubEmail,
}: {
  id: string | null;
  draft: DraftValues | null;
  members: AudienceMember[];
  tags: { value: string; label: string }[];
  canSend: boolean;
  me: { name: string; email: string };
  clubEmail: string;
}) {
  const router = useRouter();
  const [ask, question] = useConfirm();
  const [subject, setSubject] = React.useState(draft?.subject ?? "");
  const [preheader, setPreheader] = React.useState(draft?.preheader ?? "");
  const [look, setLook] = React.useState<"branded" | "plain">(draft?.look ?? "branded");
  const initialDoc = React.useMemo<RichDoc>(() => (draft?.body ? parseBody(draft.body) : EMPTY_DOC), [draft]);
  const [body, setBody] = React.useState<string>(() => JSON.stringify(initialDoc));
  const [withButton, setWithButton] = React.useState(Boolean(draft?.button));
  const [buttonLabel, setButtonLabel] = React.useState(draft?.button?.label ?? "");
  const [buttonHref, setButtonHref] = React.useState(draft?.button?.href ?? "");
  const [audience, setAudience] = React.useState<Audience>(draft?.audience ?? { kind: "all" });
  const [replyTo, setReplyTo] = React.useState<"club" | "sender">(draft?.replyTo ?? "club");
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [message, setMessage] = React.useState<Result | null>(null);
  const [reviewing, setReviewing] = React.useState(false);
  const [showList, setShowList] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [width, setWidth] = React.useState<"desktop" | "phone">("desktop");
  const [pending, startTransition] = React.useTransition();
  const [savedId, setSavedId] = React.useState(id);

  const input: BroadcastInput = {
    subject,
    preheader,
    look,
    body,
    button: withButton ? { label: buttonLabel, href: buttonHref } : null,
    audience,
    replyTo,
  };

  const picked = pick(members, audience);
  const to = picked.filter((m) => !m.unsubscribed);
  const skipped = picked.filter((m) => m.unsubscribed);
  // The base list before unticking, for the checklist.
  const base = pick(members, { ...audience, removed: [] });
  const removed = new Set(audience.removed ?? []);

  const previewPerson = to[0] ?? { name: me.name };
  const rendered = renderLetter(
    { subject: subject || "Your subject", preheader, look, body, button: withButton ? { label: buttonLabel, href: buttonHref } : null },
    previewPerson,
    "#unsubscribe",
  );

  function setKind(kind: AudienceKind) {
    setAudience({ kind, ...(kind === "plan" ? { plan: "solo" as const } : {}), ...(kind === "tag" ? { tag: tags[0]?.value } : {}), ...(kind === "people" ? { ids: [] } : {}) });
    setShowList(kind === "people");
  }

  function toggle(m: AudienceMember) {
    if (audience.kind === "people") {
      const ids = new Set(audience.ids ?? []);
      if (ids.has(m.id)) ids.delete(m.id);
      else ids.add(m.id);
      setAudience({ ...audience, ids: [...ids] });
    } else {
      const r = new Set(audience.removed ?? []);
      if (r.has(m.id)) r.delete(m.id);
      else r.add(m.id);
      setAudience({ ...audience, removed: [...r] });
    }
  }

  async function save(): Promise<string | null> {
    const r = await saveBroadcast(savedId, input);
    setErrors(r.fieldErrors ?? {});
    if (!r.ok || !r.id) {
      setMessage(r);
      return null;
    }
    if (!savedId) {
      setSavedId(r.id);
      window.history.replaceState(window.history.state, "", `/portal/admin/emails/members/${r.id}`);
    }
    return r.id;
  }

  const listForChecklist = (audience.kind === "people" ? members : base).filter((m) => {
    const q = query.trim().toLowerCase();
    return !q || m.name.toLowerCase().includes(q) || m.email.includes(q);
  });
  const isOn = (m: AudienceMember) => (audience.kind === "people" ? (audience.ids ?? []).includes(m.id) : !removed.has(m.id));

  return (
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,34rem)_minmax(0,1fr)]">
      {question}
      <div className="flex flex-col gap-6">
        {/* 1. The look */}
        <fieldset className="border border-border bg-bone-light p-5">
          <legend className={cn(ADMIN_LABEL, "px-1 text-graphite")}>Look</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {(
              [
                { v: "branded", t: "Geekdom", d: "The wordmark, the Bone card and the footer — like the site's own emails." },
                { v: "plain", t: "Plain letter", d: "No logo or card. Reads like a note from a person." },
              ] as const
            ).map((o) => (
              <Choice key={o.v} name="look" checked={look === o.v} onChange={() => setLook(o.v)} title={o.t} description={o.d} />
            ))}
          </div>
        </fieldset>

        {/* 2. Words */}
        <div className="flex flex-col gap-4 border border-border bg-bone-light p-5">
          <Field label="Subject" htmlFor="bc-subject" required error={errors.subject}>
            <Input id="bc-subject" value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={150} aria-invalid={errors.subject ? true : undefined} />
          </Field>
          <Field label="Inbox preview line" htmlFor="bc-pre" hint="The grey line after the subject in most inboxes. Optional." error={errors.preheader}>
            <Input id="bc-pre" value={preheader} onChange={(e) => setPreheader(e.target.value)} maxLength={200} />
          </Field>
          <div className="flex flex-col gap-1.5">
            <p className={cn(ADMIN_LABEL, "text-graphite")}>
              Message <span className="text-geekdom-red">*</span>
            </p>
            <p className="text-sm text-muted-foreground">
              Type <span className="font-mono text-[13px] text-graphite">{"{first name}"}</span> to greet each person by name.
            </p>
            <RichEditor doc={initialDoc} onChange={(d) => setBody(JSON.stringify(d))} label="Message" placeholder="Hi {first name}," headingLevel={2} />
            {errors.body && (
              <p role="alert" className="text-sm text-geekdom-red">
                {errors.body}
              </p>
            )}
          </div>
          <div className="flex flex-col gap-3 border-t border-border pt-4">
            <label className="flex items-center gap-2 text-sm text-graphite">
              <input type="checkbox" checked={withButton} onChange={(e) => setWithButton(e.target.checked)} className="h-4 w-4 accent-graphite" />
              Add a button
            </label>
            {withButton && (
              <div className="grid gap-3 sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)]">
                <Field label="Button says" htmlFor="bc-bl">
                  <Input id="bc-bl" value={buttonLabel} onChange={(e) => setButtonLabel(e.target.value)} maxLength={60} placeholder="RSVP on Luma" />
                </Field>
                <Field label="It opens" htmlFor="bc-bh">
                  <Input id="bc-bh" value={buttonHref} onChange={(e) => setButtonHref(e.target.value)} placeholder="https://…" inputMode="url" />
                </Field>
              </div>
            )}
            {errors.button && (
              <p role="alert" className="text-sm text-geekdom-red">
                {errors.button}
              </p>
            )}
          </div>
        </div>

        {/* 3. Who gets it */}
        <fieldset className="border border-border bg-bone-light p-5">
          <legend className={cn(ADMIN_LABEL, "px-1 text-graphite")}>Who gets it</legend>
          <div role="radiogroup" aria-label="Who gets it" className="flex flex-wrap gap-1.5">
            {KINDS.map((k) => (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={audience.kind === k}
                onClick={() => setKind(k)}
                className={cn(
                  "h-8 border px-3 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-clay",
                  audience.kind === k ? "border-graphite bg-graphite text-bone" : "border-border bg-bone text-graphite hover:border-graphite",
                )}
              >
                {AUDIENCE_LABELS[k]}
              </button>
            ))}
          </div>
          {audience.kind === "plan" && (
            <div className="mt-3 max-w-xs">
              <Combobox name="plan" label="Plan" options={PLANS} value={audience.plan ?? "solo"} onChange={(v) => setAudience({ ...audience, plan: v as Audience["plan"], removed: [] })} />
            </div>
          )}
          {audience.kind === "tag" &&
            (tags.length ? (
              <div className="mt-3 max-w-xs">
                <Combobox name="tag" label="Tag" options={tags} value={audience.tag ?? ""} onChange={(v) => setAudience({ ...audience, tag: v, removed: [] })} />
              </div>
            ) : (
              <p className="mt-3 text-sm text-muted-foreground">No current member carries a tag yet.</p>
            ))}
          {errors.audience && (
            <p role="alert" className="mt-2 text-sm text-geekdom-red">
              {errors.audience}
            </p>
          )}

          <div className="mt-4 flex flex-wrap items-baseline justify-between gap-2 border-t border-border pt-3">
            <p className="text-sm text-graphite">
              <span className="font-medium tabular-nums">{to.length}</span> {to.length === 1 ? "member gets" : "members get"} it
              {skipped.length > 0 && <span className="text-muted-foreground"> · {skipped.length} unsubscribed, left out</span>}
            </p>
            <button type="button" onClick={() => setShowList((v) => !v)} className="text-[13px] text-graphite underline decoration-clay decoration-1 underline-offset-2">
              {showList ? "Hide the list" : audience.kind === "people" ? "Pick people" : "See or untick people"}
            </button>
          </div>
          {showList && (
            <div className="mt-3">
              <div className="relative">
                <Search aria-hidden="true" className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search names or emails" aria-label="Search members" className="h-9 pl-8 text-sm" />
              </div>
              <ul className="mt-2 max-h-72 overflow-y-auto border border-border bg-bone" data-lenis-prevent>
                {listForChecklist.length === 0 ? (
                  <li className="px-3 py-2 text-sm text-muted-foreground">Nobody here.</li>
                ) : (
                  listForChecklist.map((m) => (
                    <li key={m.id} className="border-b border-border last:border-b-0">
                      <label className={cn("flex items-center gap-3 px-3 py-2 text-sm", m.unsubscribed && "text-muted-foreground")}>
                        <input type="checkbox" checked={isOn(m)} disabled={m.unsubscribed} onChange={() => toggle(m)} className="h-4 w-4 accent-graphite" />
                        <span className="min-w-0 flex-1 truncate">
                          {m.name} <span className="text-muted-foreground">· {m.email}</span>
                        </span>
                        {m.unsubscribed && <span className="shrink-0 text-[12px]">Unsubscribed</span>}
                      </label>
                    </li>
                  ))
                )}
              </ul>
            </div>
          )}
        </fieldset>

        {/* 4. Replies */}
        <fieldset className="border border-border bg-bone-light p-5">
          <legend className={cn(ADMIN_LABEL, "px-1 text-graphite")}>When they reply</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            <Choice name="reply" checked={replyTo === "club"} onChange={() => setReplyTo("club")} title={clubEmail} description="The Club inbox — anyone on the team can answer." />
            <Choice name="reply" checked={replyTo === "sender"} onChange={() => setReplyTo("sender")} title="Whoever sends it" description="Replies go to the person who presses Send." />
          </div>
        </fieldset>

        {/* Actions */}
        <div className="flex flex-wrap items-center gap-3 border border-border bg-bone-light p-4">
          <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => startTransition(async () => { const s = await save(); if (s) { setMessage({ ok: true, message: "Draft saved." }); router.refresh(); } })}>
            Save draft
          </Button>
          <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => startTransition(async () => { const r = await sendBroadcastTest(input); setErrors(r.fieldErrors ?? {}); setMessage(r); })}>
            Send a test to me
          </Button>
          {canSend ? (
            <Button
              type="button"
              variant="ink"
              size="sm"
              disabled={pending || !to.length}
              onClick={() =>
                startTransition(async () => {
                  setMessage(null);
                  if (bodyIsEmpty(body)) return setErrors({ body: "Write something first." });
                  if (await save()) setReviewing(true);
                })
              }
            >
              Review and send →
            </Button>
          ) : (
            <span className="text-[13px] text-muted-foreground">Save the draft — Management reviews and sends it.</span>
          )}
          {savedId && (
            <button
              type="button"
              disabled={pending}
              onClick={async () => {
                if (!(await ask({ title: "Delete this draft?", body: "It hasn’t been sent to anyone. This can’t be undone.", confirmLabel: "Delete draft" }))) return;
                startTransition(async () => {
                  const r = await deleteBroadcast(savedId);
                  if (r.ok) router.push("/portal/admin/emails");
                  else setMessage(r);
                });
              }}
              className="ml-auto inline-flex items-center gap-1.5 text-[13px] text-muted-foreground hover:text-graphite"
            >
              <Trash2 aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.8} />
              Delete draft
            </button>
          )}
          {message && (
            <p role={message.ok ? "status" : "alert"} className={cn("w-full text-sm", message.ok ? "text-graphite" : "text-geekdom-red")}>
              {message.message}
            </p>
          )}
        </div>

        {/* Review — the last look before it goes. */}
        {reviewing && savedId && (
          <section aria-label="Review before sending" className="border-2 border-graphite bg-bone-light p-5">
            <h2 className="text-base font-medium text-graphite">Ready to send?</h2>
            <dl className="mt-3 grid grid-cols-[7rem_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
              <dt className="text-muted-foreground">Subject</dt>
              <dd className="text-graphite">{subject}</dd>
              <dt className="text-muted-foreground">Goes to</dt>
              <dd className="text-graphite">
                {to.length} {to.length === 1 ? "member" : "members"} · {describeAudience(audience, (t) => tags.find((x) => x.value === t)?.label ?? t)}
                {(audience.removed?.length ?? 0) > 0 && ` (${audience.removed!.length} unticked)`}
              </dd>
              {skipped.length > 0 && (
                <>
                  <dt className="text-muted-foreground">Left out</dt>
                  <dd className="text-graphite">{skipped.length} who unsubscribed from Club announcements</dd>
                </>
              )}
              <dt className="text-muted-foreground">Look</dt>
              <dd className="text-graphite">{look === "plain" ? "Plain letter" : "Geekdom"}</dd>
              <dt className="text-muted-foreground">Replies go to</dt>
              <dd className="text-graphite">{replyTo === "club" ? clubEmail : me.email}</dd>
            </dl>
            <p className="mt-3 text-[13px] text-muted-foreground">Each person gets their own copy with their first name and an unsubscribe link. It can&rsquo;t be unsent.</p>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <Button
                type="button"
                variant="ink"
                size="sm"
                disabled={pending}
                onClick={() =>
                  startTransition(async () => {
                    const r = await sendBroadcast(savedId);
                    if (r.ok) router.push(`/portal/admin/emails/members/${savedId}?sent=1`);
                    else {
                      setReviewing(false);
                      setMessage(r);
                    }
                  })
                }
              >
                {pending ? "Sending…" : `Send to ${to.length} ${to.length === 1 ? "member" : "members"}`}
              </Button>
              <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => setReviewing(false)}>
                Not yet
              </Button>
            </div>
          </section>
        )}
      </div>

      {/* The email, as the first person on the list will see it. */}
      <section aria-label="Preview" className="border border-border bg-bone-light xl:sticky xl:top-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-4">
          <div className="min-w-0">
            <p className="truncate text-sm">
              <span className="font-medium text-graphite">Geekdom</span> <span className="text-graphite">· {rendered.subject}</span>
            </p>
            <p className="truncate text-[13px] text-muted-foreground">{rendered.preheader || "No preview line — most inboxes show the first words of the message."}</p>
          </div>
          <div role="radiogroup" aria-label="Preview width" className="inline-flex border border-border bg-bone">
            {(["desktop", "phone"] as const).map((w, i) => (
              <button
                key={w}
                type="button"
                role="radio"
                aria-checked={width === w}
                onClick={() => setWidth(w)}
                className={cn("h-8 px-3 text-[13px] font-medium", i > 0 && "border-l border-border", width === w ? "bg-graphite text-bone" : "text-muted-foreground hover:text-graphite")}
              >
                {w === "desktop" ? "Desktop" : "Phone"}
              </button>
            ))}
          </div>
        </div>
        <div className="flex justify-center bg-bone p-4">
          <EmailFrame title="Preview" html={rendered.html} width={width} frameKey={`bc-${width}`} className="h-[680px]" />
        </div>
        <p className="border-t border-border px-4 py-3 text-[13px] text-muted-foreground">As {previewPerson.name.split(" ")[0]} will see it. Each person sees their own first name.</p>
      </section>
    </div>
  );
}

/** A square-marker choice — never button-shaped (the billing composer's rule). */
function Choice({ name, checked, onChange, title, description }: { name: string; checked: boolean; onChange: () => void; title: string; description: string }) {
  return (
    <label className={cn("flex cursor-pointer gap-3 border p-3 transition-colors", checked ? "border-graphite bg-bone" : "border-border hover:border-graphite/60")}>
      <input type="radio" name={name} checked={checked} onChange={onChange} className="sr-only" />
      <span aria-hidden="true" className={cn("mt-1 h-3 w-3 shrink-0 border", checked ? "border-graphite bg-graphite" : "border-muted-foreground")} />
      <span className="min-w-0">
        <span className="block truncate text-sm font-medium text-graphite">{title}</span>
        <span className="block text-[13px] leading-snug text-muted-foreground">{description}</span>
      </span>
    </label>
  );
}
