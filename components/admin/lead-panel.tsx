"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { ADMIN_LABEL } from "@/components/admin/admin-ui";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { Field, Input, Textarea } from "@/components/ui/field";
import { saveLead } from "@/lib/admin/inquiry-actions";
import type { Lead } from "@/lib/admin/inquiries";
import { LEAD_STATUS_LABELS, LEAD_STATUSES, TIER_LABELS, TIERS, type LeadPatch, type LeadStatus, type Tier } from "@/lib/leads";
import { cn } from "@/lib/utils";

/*
  THE LEAD, WORKED IN ONE CARD (lib/leads.ts) — status, owner, tier, next
  step, value and notes, saved together with one button. It takes the place
  of the other requests' "yes or no" card: a sales conversation has several
  steps, and none of them emails the company. Only what changed is sent, so
  two people on one lead don't overwrite each other.
*/

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"].map((label, i) => ({
  value: String(i + 1).padStart(2, "0"),
  label,
}));
const DAYS = Array.from({ length: 31 }, (_, i) => ({ value: String(i + 1).padStart(2, "0"), label: String(i + 1) }));

export function LeadPanel({
  id,
  status: savedStatus,
  notes: savedNotes,
  lead,
  owners,
  years,
  overdue,
  setUpHref,
}: {
  id: string;
  status: LeadStatus;
  notes: string;
  lead: Lead;
  /** Everyone with admin access. */
  owners: { email: string; name: string }[];
  /** This year and next, from the server's clock. */
  years: string[];
  overdue: boolean;
  /** Management's way to set the account up once it's won; null for Staff. */
  setUpHref: string | null;
}) {
  const router = useRouter();
  const start = React.useMemo(() => {
    const [year = "", month = "", day = ""] = (lead.nextStep ?? "").split("-");
    return {
      status: savedStatus as string,
      owner: lead.owner?.email ?? "",
      tier: (lead.tierSet ? lead.tier : "") as string,
      year,
      month,
      day,
      value: lead.estAnnualCents === null ? "" : String(lead.estAnnualCents / 100),
      notes: savedNotes,
    };
  }, [savedStatus, savedNotes, lead]);
  const [v, setV] = React.useState(start);
  // A save refreshes the page's data; the form follows it.
  const [from, setFrom] = React.useState(start);
  if (from !== start) {
    setFrom(start);
    setV(start);
  }
  const [pending, setPending] = React.useState(false);
  const [message, setMessage] = React.useState<{ ok: boolean; text: string } | null>(null);
  const set = (k: keyof typeof start) => (x: string) => {
    setV((p) => ({ ...p, [k]: x }));
    setMessage(null);
  };
  const dirty = (Object.keys(start) as (keyof typeof start)[]).some((k) => v[k] !== start[k]);

  // An owner who has since lost access still shows as the owner.
  const people = [...owners, ...(lead.owner && !owners.some((o) => o.email === lead.owner!.email) ? [lead.owner] : [])];
  const other: Tier = lead.suggested.tier === "team" ? "enterprise" : "team";

  async function save() {
    const patch: LeadPatch = {};
    if (v.status !== start.status) patch.status = v.status as LeadStatus;
    if (v.owner !== start.owner) patch.ownerEmail = v.owner || null;
    if (v.tier !== start.tier) patch.tier = (v.tier || null) as Tier | null;
    if (v.notes !== start.notes) patch.notes = v.notes;
    if (v.value !== start.value) {
      const dollars = Number(v.value.replace(/[$,\s]/g, ""));
      if (v.value.trim() && !Number.isFinite(dollars)) return setMessage({ ok: false, text: "Enter the annual value in dollars, like 24000." });
      patch.estAnnualCents = v.value.trim() ? Math.round(dollars * 100) : null;
    }
    if (v.year !== start.year || v.month !== start.month || v.day !== start.day) {
      const parts = [v.year, v.month, v.day];
      if (parts.some(Boolean) && !parts.every(Boolean)) return setMessage({ ok: false, text: "Finish the next-step date, or clear it." });
      patch.nextStep = v.year ? `${v.year}-${v.month}-${v.day}` : null;
    }
    setPending(true);
    const res = await saveLead(id, patch).catch(() => ({ ok: false, message: "Couldn't save it. Check your connection and try again." }));
    setPending(false);
    setMessage({ ok: res.ok, text: res.message });
    if (res.ok) router.refresh();
  }

  return (
    <>
      <section className="border border-border bg-bone-light p-5" aria-labelledby="pipeline">
        <h2 id="pipeline" className={cn(ADMIN_LABEL, "text-graphite")}>
          Pipeline
        </h2>
        <p className="mt-1 text-[13px] text-muted-foreground">For your team only. Nothing here emails them.</p>
        <div className="mt-4 flex flex-col gap-4">
          <Field label="Status" htmlFor="lead-status">
            <Combobox id="lead-status" name="status" options={LEAD_STATUSES.map((s) => ({ value: s, label: LEAD_STATUS_LABELS[s] }))} value={v.status} onChange={set("status")} searchable={false} />
          </Field>
          <Field label="Owner" htmlFor="lead-owner">
            <Combobox id="lead-owner" name="owner" options={[{ value: "", label: "Unassigned" }, ...people.map((p) => ({ value: p.email, label: p.name || p.email }))]} value={v.owner} onChange={set("owner")} />
          </Field>
          <Field label="Tier" htmlFor="lead-tier" hint={`Suggested: ${TIER_LABELS[lead.suggested.tier]} — ${lead.suggested.why}.`}>
            <Combobox
              id="lead-tier"
              name="tier"
              options={[
                { value: "", label: `${TIER_LABELS[lead.suggested.tier]} (suggested)` },
                ...TIERS.filter((t) => t === other || t === start.tier).map((t) => ({ value: t, label: TIER_LABELS[t] })),
              ]}
              value={v.tier}
              onChange={set("tier")}
              searchable={false}
            />
          </Field>
          <Field label="Next step" htmlFor="lead-month">
            <div className="grid grid-cols-[1fr_1fr_1.25fr] gap-2">
              <Combobox id="lead-month" name="month" label="Next step — month" placeholder="Month" options={MONTHS} value={v.month} onChange={set("month")} searchable={false} />
              <Combobox name="day" label="Next step — day" placeholder="Day" options={DAYS} value={v.day} onChange={set("day")} searchable={false} />
              <Combobox name="year" label="Next step — year" placeholder="Year" options={[...new Set([...years, ...(start.year ? [start.year] : [])])].sort().map((y) => ({ value: y, label: y }))} value={v.year} onChange={set("year")} searchable={false} />
            </div>
            {overdue && <p className="text-[13px] text-geekdom-red">This date has passed.</p>}
            {(v.year || v.month || v.day) && (
              <button type="button" onClick={() => setV((p) => ({ ...p, year: "", month: "", day: "" }))} className="self-start text-[13px] text-muted-foreground underline underline-offset-2">
                Clear the date
              </button>
            )}
          </Field>
          <Field label="Estimated annual value" htmlFor="lead-value" hint="In dollars. Fill it in after the first call.">
            <Input id="lead-value" inputMode="decimal" value={v.value} onChange={(e) => set("value")(e.target.value)} placeholder="24000" />
          </Field>
          <Field label="Notes" htmlFor="lead-notes">
            <Textarea id="lead-notes" value={v.notes} onChange={(e) => set("notes")(e.target.value)} className="min-h-28" placeholder="What they need, what was quoted, who else is involved…" />
          </Field>
          <Button variant="ink" size="sm" className="self-start" disabled={!dirty || pending} onClick={save}>
            {pending ? "Saving…" : "Save"}
          </Button>
          {message && (
            <p role={message.ok ? "status" : "alert"} className={cn("text-sm", message.ok ? "text-graphite" : "text-geekdom-red")}>
              {message.text}
            </p>
          )}
        </div>
      </section>

      {savedStatus === "won" && (
        <section className="border border-graphite bg-bone-light p-5" aria-labelledby="set-up">
          <h2 id="set-up" className={cn(ADMIN_LABEL, "text-graphite")}>
            Set up their account
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            {setUpHref
              ? `Add them as a member on the ${TIER_LABELS[lead.tier]} plan — their details are filled in. Then invite them and start their billing from their record.`
              : "Management adds them as a member and starts their billing."}
          </p>
          {setUpHref && (
            <Link href={setUpHref} className="mt-3 inline-flex items-center gap-1.5 text-sm text-graphite underline decoration-clay decoration-1 underline-offset-2">
              Add them as a member
              <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.8} />
            </Link>
          )}
        </section>
      )}
    </>
  );
}
