"use client";

import * as React from "react";
import { Check } from "lucide-react";
import { Combobox } from "@/components/ui/combobox";
import { Field, Input } from "@/components/ui/field";
import { HEARD_ABOUT } from "@/lib/application-questions";
import { BUDGETS, COMPANY_SIZES, INDUSTRIES, LEAD_INTERESTS, SA_PRESENCE, TIMELINES } from "@/lib/leads";
import { cn } from "@/lib/utils";

/*
  TEAM AND ENTERPRISE, IN THE APPLICATION'S FULL SCREEN (apply-takeover.tsx) —
  Leslie's form: three short screens, one per section of the spec, mostly
  picks, no essays. A company is asked about the company; the questions a
  person answers to join the Club aren't asked at all. It posts to
  /api/inquiries (kind "team"), not /api/apply: this starts a
  conversation, not a review (lib/leads.ts).
*/

export interface CompanyValues {
  firstName: string;
  lastName: string;
  email: string;
  jobTitle: string;
  phone: string;
  linkedin: string;
  company: string;
  website: string;
  companySize: string;
  industry: string;
  industryOther: string;
  saPresence: string;
  interests: string[];
  seats: string;
  timeline: string;
  budget: string;
  heardAbout: string;
  heardAboutOther: string;
}
export type CompanyField = keyof CompanyValues;
export type CompanyErrors = Partial<Record<CompanyField, string>>;

export const BLANK_COMPANY: CompanyValues = {
  firstName: "", lastName: "", email: "", jobTitle: "", phone: "", linkedin: "",
  company: "", website: "", companySize: "", industry: "", industryOther: "", saPresence: "",
  interests: [], seats: "", timeline: "", budget: "", heardAbout: "", heardAboutOther: "",
};

export interface CompanyStep {
  id: "you" | "organization" | "looking";
  title: string;
  fields: CompanyField[];
  /** Same minimums as lib/validation/schemas.ts — the server still decides. */
  check: (v: CompanyValues) => CompanyErrors;
}

/** The first message for each field that isn't filled in well enough. */
const need = (rows: [CompanyField, boolean, string][]): CompanyErrors => Object.fromEntries(rows.filter(([, ok]) => !ok).map(([f, , m]) => [f, m]));
const len = (s: string, n: number) => s.trim().length >= n;

export const COMPANY_STEPS: CompanyStep[] = [
  {
    id: "you",
    title: "First, about you.",
    fields: ["firstName", "lastName", "email", "jobTitle", "phone", "linkedin"],
    check: (v) =>
      need([
        ["firstName", len(v.firstName, 1), "Add your first name."],
        ["lastName", len(v.lastName, 1), "Add your last name."],
        ["email", /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email.trim()), "Enter a valid email."],
        ["jobTitle", len(v.jobTitle, 2), "Add your job title."],
      ]),
  },
  {
    id: "organization",
    title: "Your organization.",
    fields: ["company", "website", "companySize", "industry", "industryOther", "saPresence"],
    check: (v) =>
      need([
        ["company", len(v.company, 2), "Add your company."],
        ["website", len(v.website, 4), "Add your company's website."],
        ["companySize", Boolean(v.companySize), "Pick your company's size."],
        ["industry", Boolean(v.industry), "Pick your industry."],
        ["saPresence", Boolean(v.saPresence), "Pick one."],
      ]),
  },
  {
    id: "looking",
    title: "What are you looking for?",
    fields: ["interests", "seats", "timeline", "budget", "heardAbout", "heardAboutOther"],
    check: (v) =>
      need([
        ["interests", v.interests.length > 0, "Pick at least one."],
        ["seats", !v.seats.trim() || /^[1-9]\d{0,5}$/.test(v.seats.trim()), "Enter a whole number."],
        ["timeline", Boolean(v.timeline), "Pick a timeline."],
      ]),
  },
];

const opts = (list: readonly string[]) => list.map((v) => ({ value: v, label: v }));

export function CompanyFields({
  step,
  v,
  errors,
  set,
}: {
  step: CompanyStep["id"];
  v: CompanyValues;
  errors: CompanyErrors;
  set: <K extends CompanyField>(k: K, val: CompanyValues[K]) => void;
}) {
  const id = (f: CompanyField) => `co-${f}`;
  const text = (f: Exclude<CompanyField, "interests">, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}, required = false, first = false) => (
    <Field label={label} htmlFor={id(f)} error={errors[f]} required={required}>
      <Input id={id(f)} name={f} value={v[f]} onChange={(e) => set(f, e.target.value)} aria-invalid={Boolean(errors[f])} {...(first ? { "data-step-focus": true } : {})} {...props} />
    </Field>
  );
  const pick = (f: Exclude<CompanyField, "interests">, label: string, list: readonly string[], required = false) => (
    <Field label={label} htmlFor={id(f)} error={errors[f]} required={required}>
      <Combobox id={id(f)} name={f} options={opts(list)} value={v[f]} onChange={(x) => set(f, x)} invalid={Boolean(errors[f])} searchable={false} />
    </Field>
  );
  const grid = "grid gap-x-5 gap-y-5 sm:grid-cols-2";

  if (step === "you")
    return (
      <div className={grid}>
        {text("firstName", "First name", { autoComplete: "given-name" }, true, true)}
        {text("lastName", "Last name", { autoComplete: "family-name" }, true)}
        {text("email", "Work email", { type: "email", inputMode: "email", autoComplete: "email" }, true)}
        {text("jobTitle", "Job title", { autoComplete: "organization-title" }, true)}
        {text("phone", "Phone", { type: "tel", autoComplete: "tel" })}
        {text("linkedin", "LinkedIn profile", { inputMode: "url" })}
      </div>
    );

  if (step === "organization")
    return (
      <div className={grid}>
        {text("company", "Company name", { autoComplete: "organization" }, true, true)}
        {text("website", "Company website", { inputMode: "url", autoComplete: "url" }, true)}
        {pick("companySize", "Company size", COMPANY_SIZES, true)}
        {pick("saPresence", "San Antonio presence", SA_PRESENCE, true)}
        {pick("industry", "Industry", INDUSTRIES, true)}
        {v.industry === "Other" && text("industryOther", "Which industry?")}
      </div>
    );

  const toggle = (x: string) => set("interests", v.interests.includes(x) ? v.interests.filter((y) => y !== x) : [...v.interests, x]);
  return (
    <div className="flex flex-col gap-6">
      <fieldset aria-describedby={errors.interests ? "co-interests-error" : undefined}>
        <legend className="text-sm font-medium text-graphite">
          Interested in
          <span aria-hidden="true" className="ml-0.5 text-geekdom-red">*</span>{" "}
          <span className="font-normal text-muted-foreground">— pick all that apply</span>
        </legend>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {LEAD_INTERESTS.map((x, n) => {
            const on = v.interests.includes(x);
            return (
              <button
                key={x}
                type="button"
                role="checkbox"
                aria-checked={on}
                onClick={() => toggle(x)}
                {...(n === 0 ? { "data-step-focus": true } : {})}
                className={cn(
                  "flex items-center gap-3 border px-3 py-2.5 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-clay",
                  on ? "border-graphite bg-graphite text-bone" : "border-border bg-bone-light text-graphite hover:border-graphite",
                )}
              >
                <span aria-hidden="true" className={cn("flex h-4 w-4 shrink-0 items-center justify-center border", on ? "border-bone/60" : "border-muted-foreground")}>
                  {on && <Check className="h-3 w-3" strokeWidth={2.5} />}
                </span>
                {x}
              </button>
            );
          })}
        </div>
        {errors.interests && (
          <p id="co-interests-error" role="alert" className="mt-2 text-sm text-geekdom-red">
            {errors.interests}
          </p>
        )}
      </fieldset>
      <div className={grid}>
        {text("seats", "How many people need access?", { inputMode: "numeric" })}
        {pick("timeline", "Timeline", TIMELINES, true)}
        {pick("budget", "Annual budget range", BUDGETS)}
        {pick("heardAbout", "How did you hear about us?", HEARD_ABOUT)}
        {v.heardAbout === "Other" && text("heardAboutOther", "How did you hear?")}
      </div>
    </div>
  );
}
