"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { ArrowUpRight } from "lucide-react";
import type { RichDoc } from "@/lib/field-notes/types";
import { RichEditor } from "@/components/admin/rich-editor";
import { RichText } from "@/components/field-notes/rich-text";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/field";
import { ADMIN_LABEL, Status } from "@/components/admin/admin-ui";
import { discardTermsDraft, publishTerms, saveTermsDraft } from "@/lib/admin/terms-actions";
import { cn } from "@/lib/utils";

/*
  THE TERMS SCREEN (app/portal/admin/terms). Top to bottom, Vercel-style:
    · IN EFFECT — the version, since when, how many members have agreed;
    · DRAFT — the editor (the admin's shared RichEditor: sections, bold,
      lists, links; paste from Word or Google Docs keeps those). Starts from
      what's published, or /terms's built-in text before the first publish.
      Saved explicitly; nothing is public until published;
    · PUBLISH — a NEW VERSION (everyone agrees again; "what changed" is
      required, and members read it) or a SMALL FIX (nobody is asked
      again), with one line on what will happen, and a confirm;
    · HISTORY — every published text, with who, when and the note.
*/

interface HistoryRow {
  id: string;
  version: string;
  kind: "new" | "fix";
  note: string;
  publishedAt: string;
  publishedBy: string;
  doc: RichDoc;
}

const day = (iso: string) => new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", month: "short", day: "numeric", year: "numeric" }).format(new Date(iso));
const SECTION = "border border-border bg-bone-light";
const HEAD = cn(ADMIN_LABEL, "flex items-baseline justify-between gap-4 border-b border-border px-5 py-3 text-muted-foreground");

export function TermsManager({
  version,
  published,
  agreed,
  members,
  draft,
  history,
  builtinHtml,
}: {
  version: string;
  published: { publishedAt: string; publishedBy: string; doc: RichDoc } | null;
  agreed: number;
  members: number;
  /** Members who have agreed to ANY version — the ones a new version asks again. */
  signedIn: number;
  draft: { doc: RichDoc; updatedAt: string | null; updatedBy: string } | null;
  history: HistoryRow[];
  builtinHtml: string;
}) {
  const router = useRouter();
  const [editing, setEditing] = React.useState(Boolean(draft));
  const [doc, setDoc] = React.useState<RichDoc | null>(draft?.doc ?? null);
  const [dirty, setDirty] = React.useState(false);
  const [kind, setKind] = React.useState<"new" | "fix">("new");
  const [note, setNote] = React.useState("");
  const [confirming, setConfirming] = React.useState(false);
  const [msg, setMsg] = React.useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = React.useTransition();

  // What the editor opens on: the saved draft, else what's published, else /terms's built-in text.
  const start: RichDoc | string = draft?.doc ?? published?.doc ?? builtinHtml;

  function run(fn: () => Promise<{ ok: boolean; message: string }>, after?: () => void) {
    setMsg(null);
    startTransition(async () => {
      const res = await fn();
      setMsg({ ok: res.ok, text: res.message });
      if (res.ok) {
        after?.();
        router.refresh();
      }
    });
  }

  const save = () => run(() => saveTermsDraft(doc ?? start), () => setDirty(false));

  return (
    <div className="flex flex-col gap-4">
      {/* ── In effect ── */}
      <section className={SECTION} aria-labelledby="terms-live">
        <h2 id="terms-live" className={HEAD}>
          <span>In effect</span>
          <a href="/terms" target="_blank" rel="noopener" className="inline-flex items-center gap-1 text-[13px] font-normal text-graphite underline decoration-clay decoration-1 underline-offset-2">
            View /terms
            <ArrowUpRight className="h-3 w-3" strokeWidth={1.7} aria-hidden="true" />
          </a>
        </h2>
        <dl className="grid grid-cols-[9rem_minmax(0,1fr)] gap-x-4 gap-y-2.5 px-5 py-4 text-sm">
          <dt className="text-muted-foreground">Version</dt>
          <dd className="text-graphite">
            {version}
            <span className="text-muted-foreground">
              {published ? ` · published ${day(published.publishedAt)} by ${published.publishedBy}` : " · the text built into the site (nothing published here yet)"}
            </span>
          </dd>
          <dt className="text-muted-foreground">Agreed</dt>
          <dd className="text-graphite">
            {agreed} of {members} current members
            <span className="text-muted-foreground"> · the rest are asked the next time they open the portal</span>
          </dd>
        </dl>
      </section>

      {/* ── Draft ── */}
      <section className={SECTION} aria-labelledby="terms-draft">
        <h2 id="terms-draft" className={HEAD}>
          <span>Draft</span>
          <span className="text-[13px] font-normal">
            {dirty ? "Unsaved changes" : draft?.updatedAt ? `Saved ${day(draft.updatedAt)}${draft.updatedBy ? ` by ${draft.updatedBy}` : ""}` : editing ? "Not saved yet" : ""}
          </span>
        </h2>
        <div className="flex flex-col gap-3 px-5 py-4">
          {!editing ? (
            <>
              <p className="text-sm text-muted-foreground">
                Edit the terms here, then publish. Paste from Word or Google Docs — section headings, bold, lists and links are kept. The page&rsquo;s title and
                opening line stay as they are.
              </p>
              <Button type="button" variant="ink" size="sm" className="self-start" onClick={() => setEditing(true)}>
                Edit the terms
              </Button>
            </>
          ) : (
            <>
              <p className="text-[13px] text-muted-foreground">
                Each <strong className="font-medium text-graphite">section heading</strong> (the H button) starts a section on /terms. Nothing here is public until
                you publish.
              </p>
              <RichEditor
                doc={start}
                onChange={(d) => {
                  setDoc(d);
                  setDirty(true);
                }}
                label="Terms of Membership"
                placeholder="Paste or write the Terms of Membership…"
                headingLevel={2}
                className="max-h-[32rem] min-h-64 overflow-y-auto"
              />
              <div className="flex flex-wrap items-center gap-3">
                <Button type="button" variant="ink" size="sm" disabled={pending || (!dirty && Boolean(draft))} onClick={save}>
                  {pending ? "Saving…" : "Save draft"}
                </Button>
                <button
                  type="button"
                  disabled={pending}
                  onClick={() =>
                    draft
                      ? run(discardTermsDraft, () => {
                          setEditing(false);
                          setDoc(null);
                          setDirty(false);
                        })
                      : (setEditing(false), setDoc(null), setDirty(false))
                  }
                  className="text-sm text-muted-foreground underline decoration-border underline-offset-2 hover:text-graphite"
                >
                  {draft ? "Discard draft" : "Cancel"}
                </button>
              </div>
            </>
          )}
        </div>
      </section>

      {/* ── Publish — only a saved draft can be published ── */}
      {draft && !dirty && (
        <section className={SECTION} aria-labelledby="terms-publish">
          <h2 id="terms-publish" className={HEAD}>
            <span>Publish</span>
          </h2>
          <div className="flex flex-col gap-4 px-5 py-4">
            <div role="radiogroup" aria-label="What kind of change" className="grid gap-2 sm:grid-cols-2">
              {(
                [
                  ["new", "A new version", "The terms changed in substance. Every member is asked to agree again the next time they open the portal."],
                  ["fix", "A small fix", "A typo, a broken link, clearer wording that changes nothing. Nobody is asked again."],
                ] as const
              ).map(([v, title, body]) => (
                <button
                  key={v}
                  type="button"
                  role="radio"
                  aria-checked={kind === v}
                  onClick={() => {
                    setKind(v);
                    setConfirming(false);
                  }}
                  className={cn("flex flex-col gap-1 border p-3 text-left", kind === v ? "border-graphite bg-bone" : "border-border hover:border-graphite")}
                >
                  <span className="flex items-center gap-2 text-sm font-medium text-graphite">
                    <span aria-hidden="true" className={cn("h-2.5 w-2.5 border", kind === v ? "border-graphite bg-graphite" : "border-border")} />
                    {title}
                  </span>
                  <span className="text-[13px] leading-relaxed text-muted-foreground">{body}</span>
                </button>
              ))}
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="terms-note" className="text-sm font-medium text-graphite">
                {kind === "new" ? "What changed" : "What you fixed"}
                <span className="font-normal text-muted-foreground">{kind === "new" ? " · members read this before they agree" : " · for the history, optional"}</span>
              </label>
              <Textarea
                id="terms-note"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={1000}
                className="min-h-20"
                placeholder={kind === "new" ? "Billing now runs on the 1st of the month, and the guest policy is clearer." : "Fixed a typo in Billing."}
              />
            </div>
            <p className="text-sm text-graphite">
              {kind === "new"
                ? `/terms changes at once, and all ${members} current members will be asked to agree at their next visit${members - agreed > 0 ? "" : ""}.`
                : `/terms changes at once. It stays version ${version}; the ${agreed} who agreed stay agreed.`}
            </p>
            {!confirming ? (
              <Button type="button" variant="ink" size="sm" className="self-start" disabled={pending || (kind === "new" && note.trim().length < 10)} onClick={() => setConfirming(true)}>
                {kind === "new" ? "Publish a new version…" : "Publish the fix…"}
              </Button>
            ) : (
              <div className="flex flex-wrap items-center gap-3 border border-border bg-bone p-3">
                <span className="text-sm text-graphite">{kind === "new" ? "Publish it and ask every member to agree again?" : "Publish the fix?"}</span>
                <Button
                  type="button"
                  variant="ink"
                  size="sm"
                  disabled={pending}
                  onClick={() =>
                    run(
                      () => publishTerms(kind, note),
                      () => {
                        setConfirming(false);
                        setEditing(false);
                        setDoc(null);
                        setNote("");
                      },
                    )
                  }
                >
                  {pending ? "Publishing…" : "Publish"}
                </Button>
                <button type="button" onClick={() => setConfirming(false)} className="text-sm text-muted-foreground underline underline-offset-2">
                  Cancel
                </button>
              </div>
            )}
          </div>
        </section>
      )}

      {msg && (
        <p role={msg.ok ? "status" : "alert"} className={cn("text-sm", msg.ok ? "text-graphite" : "text-geekdom-red")}>
          {msg.text}
        </p>
      )}

      {/* ── History ── */}
      <section className={SECTION} aria-labelledby="terms-history">
        <h2 id="terms-history" className={HEAD}>
          <span>History</span>
        </h2>
        {history.length === 0 ? (
          <p className="px-5 py-4 text-sm text-muted-foreground">Nothing published here yet. /terms shows the text built into the site (version {version}).</p>
        ) : (
          <ul>
            {history.map((h, i) => (
              <li key={h.id} className="border-t border-border first:border-t-0">
                <details className="group">
                  <summary className="grid cursor-pointer list-none grid-cols-[7.5rem_minmax(0,1fr)_auto] items-baseline gap-x-4 px-5 py-2.5 text-sm hover:bg-bone">
                    <span className="tabular-nums text-muted-foreground">{day(h.publishedAt)}</span>
                    <span className="min-w-0 truncate text-graphite">
                      {h.kind === "new" ? `Version ${h.version}` : `Fix to ${h.version}`}
                      <span className="text-muted-foreground">
                        {" "}
                        · {h.publishedBy}
                        {h.note ? ` · ${h.note}` : ""}
                      </span>
                    </span>
                    {/* Older texts: "Replaced by a fix" when a newer text kept the same version, else "Earlier version". */}
                    <Status kind={i === 0 ? "progress" : "closed"}>
                      {i === 0 ? "In effect" : history.slice(0, i).some((n) => n.version === h.version) ? "Replaced by a fix" : "Earlier version"}
                    </Status>
                  </summary>
                  <div className="note-rich max-h-96 overflow-y-auto border-t border-border bg-bone px-5 py-4 text-sm">
                    <RichText doc={h.doc} />
                  </div>
                </details>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
