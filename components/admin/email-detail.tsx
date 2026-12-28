"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Monitor, Pencil, RotateCcw, Smartphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { Field, Input, Textarea } from "@/components/ui/field";
import { ADMIN_CHIP, ADMIN_LABEL } from "@/components/admin/admin-ui";
import { cn } from "@/lib/utils";
import { previewEmailEdit, resetEmailEdit, saveEmailEdit, sendTestEmail } from "@/lib/admin/email-actions";

/*
  ONE AUTOMATIC EMAIL (app/portal/admin/emails/automatic/[key]) — opened
  from the Emails page's list. Reads top to bottom: what it is, who gets
  it and when, the two things you can do (send yourself a test; Management:
  change the wording), then the email itself, large, as it arrives
  (sandboxed — its links don't navigate the admin).

  EDIT WORDING swaps the page into the editor: the email's words as fields
  on the left, the email redrawn beside them as you type (the server
  renders the real template). Merge fields are chips that drop in at the
  cursor. Inline, not a slide-out: the point is to watch the email change.
*/

export interface EmailView {
  key: string;
  group: string;
  title: string;
  to: string;
  when: string;
  subject: string;
  preheader: string;
  html: string;
  edit: {
    defaults: Record<string, string>;
    labels: Record<string, string>;
    required: string[];
    tokens: string[];
    /** Staff's saved changes (only fields that differ from the original). */
    saved: Record<string, string>;
  } | null;
}

type Result = { ok: boolean; message: string };

export function EmailDetail({ email, canEdit }: { email: EmailView; canEdit: boolean }) {
  const [width, setWidth] = React.useState<"desktop" | "phone">("desktop");
  const [result, setResult] = React.useState<Result | null>(null);
  const [editing, setEditing] = React.useState(false);
  const [pending, startTransition] = React.useTransition();
  const edited = Boolean(email.edit && Object.keys(email.edit.saved).length);

  return (
    <div className="flex flex-col gap-6">
      <Link href="/portal/admin/emails" className="inline-flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-graphite">
        <ArrowLeft aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.8} />
        All emails
      </Link>

      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-5">
        <div className="min-w-0">
          <h2 className="flex flex-wrap items-baseline gap-2 text-xl font-medium text-graphite">
            {email.title}
            {edited && <span className={cn(ADMIN_CHIP, "font-normal")}>Wording edited</span>}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            To {email.to.charAt(0).toLowerCase() + email.to.slice(1)} · {email.when}
          </p>
        </div>
        {!editing && (
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => startTransition(async () => setResult(await sendTestEmail(email.key)))}>
              {pending ? "Sending…" : "Send a test to me"}
            </Button>
            {email.edit && canEdit && (
              <Button
                type="button"
                variant="ink"
                size="sm"
                onClick={() => {
                  setResult(null);
                  setEditing(true);
                }}
              >
                <Pencil aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.8} />
                Edit wording
              </Button>
            )}
          </div>
        )}
      </div>
      {result && (
        <p role={result.ok ? "status" : "alert"} className={cn("-mt-3 text-sm", result.ok ? "text-graphite" : "text-geekdom-red")}>
          {result.message}
        </p>
      )}

      {editing && email.edit ? (
        <section className="border border-border bg-bone-light">
          <EmailEditor
            emailKey={email.key}
            edit={email.edit}
            width={width}
            setWidth={setWidth}
            onDone={(r) => {
              setEditing(false);
              if (r) setResult(r);
            }}
          />
        </section>
      ) : (
        <section aria-label="The email" className="border border-border bg-bone-light">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3">
            <div className="min-w-0">
              <p className="truncate text-sm">
                <span className="font-medium text-graphite">Geekdom</span> <span className="text-graphite">· {email.subject}</span>
              </p>
              <p className="truncate text-[13px] text-muted-foreground">{email.preheader}</p>
            </div>
            <WidthToggle width={width} setWidth={setWidth} />
          </div>
          <div className="flex justify-center bg-bone p-4 sm:p-6">
            <EmailFrame title={`Preview: ${email.title}`} html={email.html} width={width} frameKey={email.key + width + email.html.length} />
          </div>
          <p className="border-t border-border px-5 py-3 text-[13px] text-muted-foreground">
            Names, dates and amounts are samples — the real email fills in each person&rsquo;s own.
            {email.edit && !canEdit && " Management can change the wording."}
          </p>
        </section>
      )}
    </div>
  );
}

function InboxLine({ subject, preheader }: { subject: string; preheader: string }) {
  return (
    <div className="mt-4 border border-border bg-bone px-4 py-3">
      <p className="text-[12px] text-muted-foreground">In their inbox</p>
      <p className="mt-1 truncate text-sm">
        <span className="font-medium text-graphite">Geekdom</span> <span className="text-graphite">· {subject}</span>
      </p>
      <p className="truncate text-[13px] text-muted-foreground">{preheader}</p>
    </div>
  );
}

function WidthToggle({ width, setWidth }: { width: "desktop" | "phone"; setWidth: (w: "desktop" | "phone") => void }) {
  return (
    <div role="radiogroup" aria-label="Preview width" className="inline-flex border border-border bg-bone">
      {(["desktop", "phone"] as const).map((w, i) => (
        <button
          key={w}
          type="button"
          role="radio"
          aria-checked={width === w}
          onClick={() => setWidth(w)}
          className={cn("inline-flex h-8 items-center gap-1.5 px-3 text-[13px] font-medium", i > 0 && "border-l border-border", width === w ? "bg-graphite text-bone" : "text-muted-foreground hover:text-graphite")}
        >
          {w === "desktop" ? <Monitor aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.7} /> : <Smartphone aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.7} />}
          {w === "desktop" ? "Desktop" : "Phone"}
        </button>
      ))}
    </div>
  );
}

export function EmailFrame({ title, html, width, frameKey, className }: { title: string; html: string; width: "desktop" | "phone"; frameKey: string; className?: string }) {
  return (
    // Sandboxed: the email's own links don't take over the admin.
    <iframe
      key={frameKey}
      title={title}
      srcDoc={html}
      sandbox="allow-popups allow-popups-to-escape-sandbox"
      className={cn("h-[760px] border border-border bg-white", width === "phone" ? "w-[390px] max-w-full" : "w-full max-w-[720px]", className)}
    />
  );
}

function EmailEditor({
  emailKey,
  edit,
  width,
  setWidth,
  onDone,
}: {
  emailKey: string;
  edit: NonNullable<EmailView["edit"]>;
  width: "desktop" | "phone";
  setWidth: (w: "desktop" | "phone") => void;
  onDone: (r: Result | null) => void;
}) {
  const router = useRouter();
  const [ask, question] = useConfirm();
  const start = React.useMemo(() => ({ ...edit.defaults, ...edit.saved }), [edit]);
  const [values, setValues] = React.useState<Record<string, string>>(start);
  const [preview, setPreview] = React.useState<{ subject: string; preheader: string; html: string } | null>(null);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [message, setMessage] = React.useState<Result | null>(null);
  const [pending, startTransition] = React.useTransition();
  const lastFocus = React.useRef<{ field: string; el: HTMLInputElement | HTMLTextAreaElement } | null>(null);
  const fields = Object.keys(edit.defaults);
  const changed = fields.some((f) => (values[f] ?? "").trim() !== (start[f] ?? "").trim());

  // Redraw the email as they type — the server renders the real template.
  React.useEffect(() => {
    let live = true;
    const t = window.setTimeout(() => {
      previewEmailEdit(emailKey, values)
        .then((p) => live && p && setPreview(p))
        .catch(() => {});
    }, 350);
    return () => {
      live = false;
      window.clearTimeout(t);
    };
  }, [emailKey, values]);

  function insert(token: string) {
    const target = lastFocus.current;
    const field = target?.field ?? fields.find((f) => f !== "subject" && f !== "preheader") ?? "subject";
    const text = `{${token}}`;
    setValues((v) => {
      const cur = v[field] ?? "";
      const el = target?.el;
      const at = el && target.field === field ? (el.selectionStart ?? cur.length) : cur.length;
      return { ...v, [field]: cur.slice(0, at) + text + cur.slice(el && target.field === field ? (el.selectionEnd ?? at) : at) };
    });
  }

  function save() {
    startTransition(async () => {
      const r = await saveEmailEdit(emailKey, values);
      setErrors(r.fieldErrors ?? {});
      if (r.ok) {
        router.refresh();
        onDone(r);
      } else setMessage(r);
    });
  }

  async function reset() {
    if (!(await ask({ title: "Go back to the original wording?", body: "The changes made to this email are removed.", confirmLabel: "Use the original", keepLabel: "Keep the changes" }))) return;
    startTransition(async () => {
      const r = await resetEmailEdit(emailKey);
      if (r.ok) {
        router.refresh();
        onDone(r);
      } else setMessage(r);
    });
  }

  return (
    <div className="grid gap-0 xl:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
      {question}
      <div className="flex flex-col gap-4 border-b border-border p-5 xl:border-b-0 xl:border-r">
        {edit.tokens.length > 0 && (
          <div>
            <p className={cn(ADMIN_LABEL, "text-graphite")}>Merge fields</p>
            <p className="mt-0.5 text-[13px] text-muted-foreground">Filled in with each person&rsquo;s details. Click one to add it where your cursor is.</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {edit.tokens.map((t) => (
                <button
                  key={t}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => insert(t)}
                  className={cn(ADMIN_CHIP, "font-mono hover:border-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-clay")}
                >
                  {`{${t}}`}
                </button>
              ))}
            </div>
          </div>
        )}
        {fields.map((f) => {
          const id = `ef-${f}`;
          const required = edit.required.includes(f);
          const isOriginal = (values[f] ?? "").trim() === edit.defaults[f].trim();
          const common = {
            id,
            value: values[f] ?? "",
            "aria-invalid": errors[f] ? true : undefined,
            onFocus: (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => (lastFocus.current = { field: f, el: e.currentTarget }),
            onSelect: (e: React.SyntheticEvent<HTMLInputElement | HTMLTextAreaElement>) => (lastFocus.current = { field: f, el: e.currentTarget }),
            onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setValues((v) => ({ ...v, [f]: e.target.value })),
          };
          return (
            <Field
              key={f}
              label={edit.labels[f]}
              htmlFor={id}
              required={required}
              error={errors[f]}
              hint={
                !isOriginal ? (
                  <button type="button" className="text-[13px] text-graphite underline decoration-clay decoration-1 underline-offset-2" onClick={() => setValues((v) => ({ ...v, [f]: edit.defaults[f] }))}>
                    Use the original
                  </button>
                ) : undefined
              }
            >
              {f === "subject" || f === "preheader" || f === "eyebrow" || f === "heading" || f.startsWith("button") ? (
                <Input {...common} />
              ) : (
                <Textarea {...common} rows={Math.min(6, Math.max(2, Math.ceil((values[f] ?? "").length / 48)))} className="min-h-0" />
              )}
            </Field>
          );
        })}
        <p className="text-[13px] text-muted-foreground">Leave a paragraph or the small print blank to leave it out. Amounts, dates, links and tables stay as the site sets them.</p>
        <div className="sticky bottom-0 -mx-5 -mb-5 flex flex-wrap items-center gap-3 border-t border-border bg-bone-light px-5 py-3">
          <Button type="button" variant="ink" size="sm" disabled={pending || !changed} onClick={save}>
            {pending ? "Saving…" : "Save wording"}
          </Button>
          <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => onDone(null)}>
            Cancel
          </Button>
          {Object.keys(edit.saved).length > 0 && (
            <button type="button" disabled={pending} onClick={reset} className="inline-flex items-center gap-1.5 text-[13px] text-muted-foreground hover:text-graphite">
              <RotateCcw aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.8} />
              Reset to original
            </button>
          )}
          {message && (
            <p role={message.ok ? "status" : "alert"} className={cn("w-full text-sm", message.ok ? "text-graphite" : "text-geekdom-red")}>
              {message.message}
            </p>
          )}
        </div>
      </div>
      <div className="min-w-0 bg-bone p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className={cn(ADMIN_LABEL, "text-graphite")}>As it will look</p>
          <WidthToggle width={width} setWidth={setWidth} />
        </div>
        {preview && <InboxLine subject={preview.subject} preheader={preview.preheader} />}
        <div className="mt-4 flex justify-center">
          {preview ? <EmailFrame title="Preview of your edit" html={preview.html} width={width} frameKey={`edit-${width}`} /> : <p className="py-20 text-sm text-muted-foreground">Drawing the email…</p>}
        </div>
      </div>
    </div>
  );
}
