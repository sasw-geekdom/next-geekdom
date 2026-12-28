"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, ArrowUpRight, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/field";
import { HEADING, LINK_ARROW, MONO, ARROW } from "@/components/site/section";
import { cn } from "@/lib/utils";
import { PhotoField } from "@/components/portal/photo-field";
import { TopicInput } from "@/components/portal/topic-input";
import { HeadlineField } from "@/components/portal/headline-field";
import { Switch } from "@/components/ui/switch";
import { CardSetup } from "@/components/portal/billing-live";
import { saveMyProfile, type ProfileInput } from "@/lib/portal/profile-actions";
import { peopleToMeet, type PersonToMeet } from "@/lib/portal/people-actions";
import { finishWelcome } from "@/lib/portal/onboarding-actions";
import { acceptTerms } from "@/lib/portal/terms-actions";
import { TERMS_PATH } from "@/lib/terms";

/*
  THE WELCOME FLOW (app/portal/welcome) — five short steps, in the
  member portal's brand: Bone, square, Rubik, a mono step line.

  REQUIRED (Geekdom, November 2026): no skipping. The profile step needs a
  photo, a headline and "About you" (links are optional); the membership
  step needs billing in place — a member with nothing on file saves a card
  before Continue (saving charges nothing). proxy.ts keeps every other
  portal page behind it until it's finished.

  THE TERMS OF MEMBERSHIP are agreed on their own step, with the directory
  switch. Required: the portal stays closed until it's recorded
  (lib/portal/gate.ts).
*/

export type MembershipCase =
  | { kind: "team"; owner: string; company: string }
  | { kind: "complimentary"; label: string; until: string | null }
  | { kind: "paying"; price: string; card: string | null; next: string | null; coworks?: boolean }
  | { kind: "card"; card: string; other: string[] }
  | { kind: "none"; price: string; stripe: boolean };

interface Props {
  /** Staff preview: nothing saves, and step 2 can show every membership case. */
  preview?: boolean;
  member: {
    name: string;
    photo: string | null;
    plan: string;
    profile: Omit<ProfileInput, "name">;
    /** They've already agreed to the CURRENT terms (lib/terms.ts). */
    termsAgreed: boolean;
  };
  membership: MembershipCase;
  /** "Ask me about" topics other members use — offered as suggestions. */
  topicSuggestions?: string[];
  /** Some fields came from their application (lib/application-prefill.ts) — say so. */
  prefilled?: boolean;
  /** Where to open: the first step they haven't finished (the server works it out from what's SAVED). */
  startStep?: number;
}

/*
  ONE QUESTION PER SCREEN (Jesse, December 2026: the profile step asked for
  seven fields, two switches and the Terms at once — "really busy", and
  it's the first thing a member sees). The /apply rhythm Geekdom liked:
    1. Your photo    photo + headline, beside the directory row they make
    2. About you     a few sentences, "Ask me about"
    3. The terms     whether to be listed, links (optional), and the terms
    4. Membership    what applies to them (MembershipStep)
    5. You're in     people to meet, where to start
  The profile is SAVED at the end of step 2 and the terms at step 3, so a
  member who closes the tab halfway keeps what they wrote — and comes BACK
  to the first step they haven't finished (`startStep`, from the welcome
  page), not to step 1.
*/
const STEPS = ["Your photo", "About you", "The terms", "Membership", "You're in"];

/** Sample cases for the staff preview's "Preview as" switch. */
const PREVIEW_CASES: { label: string; m: MembershipCase }[] = [
  { label: "Complimentary", m: { kind: "complimentary", label: "DEVSA community", until: "November 19, 2027" } },
  { label: "Paying", m: { kind: "paying", price: "$100/month", card: "Visa •••• 4242", next: "December 19, 2026" } },
  { label: "Card on file", m: { kind: "card", card: "Visa •••• 4242", other: ["Community Membership"] } },
  { label: "Nothing on file", m: { kind: "none", price: "$100/month", stripe: true } },
  { label: "Teammate", m: { kind: "team", owner: "Ana Planner", company: "QA Clinic Group" } },
];

export function WelcomeFlow({ member, membership, preview = false, topicSuggestions = [], prefilled = false, startStep = 0 }: Props) {
  const router = useRouter();
  // Back where they stopped — their answers are saved, so starting over at step 1 only felt like it.
  const [step, setStep] = React.useState(Math.min(Math.max(startStep, 0), 3));
  const [leaving, setLeaving] = React.useState(false);
  const [p, setP] = React.useState(member.profile);
  const [photo, setPhoto] = React.useState<string | null>(member.photo);

  async function done(to = "/portal") {
    setLeaving(true);
    await finishWelcome();
    router.push(to);
  }

  const go = (n: number) => {
    setStep(n);
    window.scrollTo({ top: 0 });
  };

  return (
    <div className="flex max-w-4xl flex-col gap-5">
      <ol aria-label="Getting started" className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {STEPS.map((label, i) => (
          <li key={label} className="flex items-center gap-3" aria-current={i === step ? "step" : undefined}>
            {i > 0 && <span aria-hidden="true" className="h-px w-4 bg-border" />}
            <span className={cn(MONO.label, "inline-flex items-center gap-2", i === step ? "text-graphite" : "text-muted-foreground")}>
              <span
                aria-hidden="true"
                className={cn(
                  "flex h-5 w-5 items-center justify-center border text-[10px]",
                  i < step ? "border-graphite bg-graphite text-bone" : i === step ? "border-graphite text-graphite" : "border-border",
                )}
              >
                {i < step ? <Check className="h-3 w-3" strokeWidth={2.2} /> : i + 1}
              </span>
              <span className={cn(i !== step && "max-sm:sr-only")}>{label}</span>
            </span>
          </li>
        ))}
      </ol>

      {step === 0 && <PhotoStep name={member.name} p={p} setP={setP} photo={photo} setPhoto={setPhoto} preview={preview} prefilled={prefilled} onNext={() => go(1)} />}
      {step === 1 && (
        <AboutStep name={member.name} p={p} setP={setP} preview={preview} prefilled={prefilled} topicSuggestions={topicSuggestions} onNext={() => go(2)} onBack={() => go(0)} />
      )}
      {step === 2 && <TermsStep name={member.name} p={p} setP={setP} agreedAlready={member.termsAgreed} preview={preview} onNext={() => go(3)} onBack={() => go(1)} />}
      {step === 3 && <MembershipStep membership={membership} plan={member.plan} preview={preview} onNext={() => go(4)} onBack={() => go(2)} />}
      {step === 4 && (
        <section className="border border-border bg-bone-light p-6 sm:p-8">
          <h2 className={cn(HEADING.subhead, "text-graphite")}>You&rsquo;re in.</h2>
          <p className="mt-2 max-w-xl leading-relaxed text-muted-foreground">
            The Club is the people on the third floor. Here&rsquo;s where to start finding them.
          </p>
          <PeopleToMeet go={(href) => done(href)} leaving={leaving} />
          <ul className="mt-6 flex flex-col gap-3">
            {[
              { href: "/portal/directory", label: "See who's in the directory" },
              { href: "/portal/rooms", label: "Book a conference room" },
              { href: "/portal/resources", label: "Wi-Fi, hours and the basics" },
            ].map((l) => (
              <li key={l.href}>
                <button type="button" onClick={() => done(l.href)} disabled={leaving} className={cn("text-left", LINK_ARROW)}>
                  {l.label}
                  <ArrowRight aria-hidden="true" className={ARROW.internal} />
                </button>
              </li>
            ))}
          </ul>
          <Button type="button" variant="ink" className="mt-8" onClick={() => done()} disabled={leaving}>
            {leaving ? "Opening…" : "Go to your dashboard"}
          </Button>
        </section>
      )}
    </div>
  );
}

type Profile = Props["member"]["profile"];
type SetProfile = React.Dispatch<React.SetStateAction<Profile>>;

/** One step's frame: a question as the heading, one line under it, the fields, then Continue (and Back). */
function StepCard({
  title,
  lede,
  note,
  children,
  error,
  pending,
  next = "Continue",
  onSubmit,
  onBack,
}: {
  title: string;
  lede: string;
  note?: React.ReactNode;
  children: React.ReactNode;
  error?: string | null;
  pending?: boolean;
  next?: string;
  onSubmit: () => void;
  onBack?: () => void;
}) {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
      noValidate
      className="border border-border bg-bone-light p-6 sm:p-8"
    >
      <h2 className={cn(HEADING.subhead, "text-graphite")}>{title}</h2>
      <p className="mt-1.5 max-w-xl leading-relaxed text-muted-foreground">{lede}</p>
      {note}
      <div className="mt-5 flex flex-col gap-5">{children}</div>
      {error && (
        <p role="alert" className="mt-4 text-sm text-geekdom-red">
          {error}
        </p>
      )}
      <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-border pt-5">
        <Button type="submit" variant="ink" disabled={pending}>
          {pending ? "Saving…" : next}
        </Button>
        {onBack && (
          <button type="button" onClick={onBack} className="text-sm text-muted-foreground underline underline-offset-2 hover:text-graphite">
            Back
          </button>
        )}
      </div>
    </form>
  );
}

const PREFILLED = (
  <p className="mt-3 max-w-xl border-l-2 border-clay pl-3 text-sm leading-relaxed text-graphite">We started this from your application. Change anything you like.</p>
);

function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
}

/** Step 1 — the photo and the one line under their name, beside the directory row they make. */
function PhotoStep({
  name,
  p,
  setP,
  photo,
  setPhoto,
  preview,
  prefilled,
  onNext,
}: {
  name: string;
  p: Profile;
  setP: SetProfile;
  photo: string | null;
  setPhoto: (v: string | null) => void;
  preview: boolean;
  prefilled: boolean;
  onNext: () => void;
}) {
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  return (
    <StepCard
      title="How members will see you."
      lede="Your photo and one line about what you do — the first thing members see when they look you up."
      note={prefilled ? PREFILLED : undefined}
      onSubmit={() => {
        const missing: Record<string, string> = {};
        if (!photo) missing.photo = "Add a photo — it's how members recognize you on the floor.";
        if (!p.headline.trim()) missing.headline = "Add a line about what you do.";
        setErrors(missing);
        if (!Object.keys(missing).length) onNext();
      }}
    >
      {/* Fields left, the row they make right — side by side, so Continue stays on a laptop screen. */}
      <div className="grid gap-6 sm:grid-cols-[minmax(0,1fr)_15rem]">
        <div className="flex flex-col gap-5">
        <div>
          <p className="mb-2 text-sm font-medium text-graphite">Photo</p>
          <PhotoField photo={photo} name={name} onChange={setPhoto} local={preview} />
          {errors.photo && (
            <p role="alert" className="mt-2 text-sm text-geekdom-red">
              {errors.photo}
            </p>
          )}
        </div>
        <Field label="Headline" htmlFor="w-headline" error={errors.headline}>
          <HeadlineField
            id="w-headline"
            value={p.headline}
            onChange={(v) => setP((x) => ({ ...x, headline: v }))}
            placeholder="What you're building or what you do — e.g. Building scheduling tools for clinics"
            invalid={Boolean(errors.headline)}
          />
        </Field>
        </div>
        {/* The directory's own row, live as they type — the answer to "how will members see me?" */}
        <div className="sm:pt-7">
          <p className={cn(MONO.label, "mb-2 text-muted-foreground")}>In the directory</p>
          <div className="flex items-center gap-3 border border-border bg-bone px-3 py-2.5">
            {photo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={photo} alt="" width={40} height={40} className="h-10 w-10 shrink-0 object-cover" />
            ) : (
              <span aria-hidden="true" className={cn(MONO.micro, "flex h-10 w-10 shrink-0 items-center justify-center bg-graphite text-bone")}>
                {initials(name)}
              </span>
            )}
            <span className="min-w-0 leading-tight">
              <span className="block truncate font-medium text-graphite">{name}</span>
              <span className="block truncate text-sm text-muted-foreground">{p.headline || "Your headline"}</span>
            </span>
          </div>
        </div>
      </div>
    </StepCard>
  );
}

/** Step 2 — who they are and what to ask them. Saves the profile. */
function AboutStep({
  name,
  p,
  setP,
  preview,
  prefilled,
  topicSuggestions,
  onNext,
  onBack,
}: {
  name: string;
  p: Profile;
  setP: SetProfile;
  preview: boolean;
  prefilled: boolean;
  topicSuggestions: string[];
  onNext: () => void;
  onBack: () => void;
}) {
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [error, setError] = React.useState<string | null>(null);
  const [pending, startTransition] = React.useTransition();
  return (
    <StepCard
      title="What should members ask you about?"
      lede="The directory is how members find the person who knows the thing."
      note={prefilled ? PREFILLED : undefined}
      error={error}
      pending={pending}
      onBack={onBack}
      onSubmit={() => {
        setError(null);
        const missing: Record<string, string> = {};
        if (p.bio.trim().length < 20) missing.bio = "Add a few sentences about you.";
        if (!p.askMeAbout.length) missing.askMeAbout = "Add at least one thing members can ask you about.";
        setErrors(missing);
        if (Object.keys(missing).length) return;
        if (preview) return onNext(); // the staff preview saves nothing
        startTransition(async () => {
          const res = await saveMyProfile({ name, ...p });
          if (res.ok) onNext();
          else setError(res.message);
        });
      }}
    >
      <Field label="About you" htmlFor="w-bio" hint="A few sentences — what you're working on, what you'd like help with." error={errors.bio}>
        <Textarea id="w-bio" rows={3} value={p.bio} maxLength={2000} onChange={(e) => setP((x) => ({ ...x, bio: e.target.value }))} />
      </Field>
      <Field label="Ask me about" htmlFor="w-topics" hint="Topics you're happy to be asked about — fundraising, B2B sales, Rails." error={errors.askMeAbout}>
        <TopicInput id="w-topics" value={p.askMeAbout} onChange={(v) => setP((x) => ({ ...x, askMeAbout: v }))} suggestions={topicSuggestions} invalid={Boolean(errors.askMeAbout)} />
      </Field>
    </StepCard>
  );
}

/** Step 3 — the Terms of Membership, and whether to be listed. Records the agreement. */
function TermsStep({
  name,
  p,
  setP,
  agreedAlready,
  preview,
  onNext,
  onBack,
}: {
  name: string;
  p: Profile;
  setP: SetProfile;
  agreedAlready: boolean;
  preview: boolean;
  onNext: () => void;
  onBack: () => void;
}) {
  const [agreed, setAgreed] = React.useState(agreedAlready);
  const [links, setLinks] = React.useState(Boolean(p.website || p.linkedin));
  const [error, setError] = React.useState<string | null>(null);
  const [pending, startTransition] = React.useTransition();
  return (
    <StepCard
      title="Almost done."
      lede="How other members can find you, and the terms every member agrees to."
      error={error}
      pending={pending}
      onBack={onBack}
      onSubmit={() => {
        setError(null);
        if (!agreed) return setError("Agree to the Terms of Membership to continue.");
        if (preview) return onNext();
        startTransition(async () => {
          if (!agreedAlready) {
            const t = await acceptTerms();
            if (!t.ok) return setError(t.message);
          }
          // The listing choice is part of the profile.
          const res = await saveMyProfile({ name, ...p });
          if (res.ok) onNext();
          else setError(res.message);
        });
      }}
    >
      <div className="flex flex-col gap-1.5">
        <Switch checked={p.listed} onChange={(v) => setP((x) => ({ ...x, listed: v }))} label="List me in the member directory" />
        <p className="text-sm text-muted-foreground">
          {p.listed ? "Other members can find you and ask for an intro. Your email and phone are never shown." : "You're hidden — other members won't find you. Change it any time at Profile."}
        </p>
      </div>
      {links ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Website" htmlFor="w-site">
            <Input id="w-site" value={p.website} onChange={(e) => setP((x) => ({ ...x, website: e.target.value }))} placeholder="yourcompany.com" />
          </Field>
          <Field label="LinkedIn" htmlFor="w-li">
            <Input id="w-li" value={p.linkedin} onChange={(e) => setP((x) => ({ ...x, linkedin: e.target.value }))} placeholder="linkedin.com/in/you" />
          </Field>
        </div>
      ) : (
        <button type="button" onClick={() => setLinks(true)} className="w-fit text-sm text-graphite underline decoration-clay decoration-1 underline-offset-4">
          + Add your website or LinkedIn (optional)
        </button>
      )}
      <div className="flex flex-col gap-1.5 border-t border-border pt-5">
        <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1">
          {/* The link is OUTSIDE the switch's label, so reading them doesn't flip it. */}
          <Switch
            checked={agreed}
            onChange={(v) => {
              setAgreed(v);
              if (v) setError(null);
            }}
            label="I agree to the Terms of Membership"
          />
          <a href={TERMS_PATH} target="_blank" rel="noopener" className={cn(LINK_ARROW, "text-sm")}>
            Read them
            <ArrowUpRight aria-hidden="true" className={ARROW.external} />
          </a>
        </span>
        <p className="text-sm text-muted-foreground">How the Club works — the space, guests, billing and leaving. Required to open the portal.</p>
      </div>
    </StepCard>
  );
}

function MembershipStep({
  membership,
  plan,
  preview,
  onNext,
  onBack,
}: {
  membership: MembershipCase;
  plan: string;
  preview: boolean;
  onNext: () => void;
  onBack: () => void;
}) {
  const [saved, setSaved] = React.useState<string | null>(null);
  const [adding, setAdding] = React.useState(false);
  const [previewAs, setPreviewAs] = React.useState(0);
  const m = preview ? PREVIEW_CASES[previewAs].m : membership;
  const needsCard = !preview && m.kind === "none" && !saved;

  const body = (() => {
    switch (m.kind) {
      case "team":
        return <p className="leading-relaxed text-graphite">Your membership is part of {m.company || `${m.owner}'s team`}, and {m.owner} handles the billing. Nothing to set up.</p>;
      case "complimentary":
        return (
          <p className="leading-relaxed text-graphite">
            Your membership is complimentary{m.until ? ` until ${m.until}` : ""}, courtesy of {m.label}. Nothing to pay{m.until ? " until then — we'll remind you before it ends" : ""}.
          </p>
        );
      case "paying":
        return (
          <div className="flex flex-col gap-4">
          <dl className="grid grid-cols-[8rem_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
            <dt className="text-muted-foreground">Plan</dt>
            <dd className="text-graphite">Club · {plan} · {m.price}</dd>
            {m.card && (
              <>
                <dt className="text-muted-foreground">Card</dt>
                <dd className="text-graphite">{m.card}</dd>
              </>
            )}
            {m.next && (
              <>
                <dt className="text-muted-foreground">Next payment</dt>
                <dd className="text-graphite">{m.next}</dd>
              </>
            )}
          </dl>
          {/* What happens next — autopay, and where the receipts live. */}
          <p className="text-sm leading-relaxed text-muted-foreground">
            {m.coworks
              ? `Billed monthly through Coworks for now${m.card ? `, on ${m.card}` : ""} — nothing to pay by hand. The Club team will move it to Geekdom’s own billing and let you know first; you’re never charged twice.`
              : `Renews monthly${m.card ? ` on ${m.card}` : ""} — nothing to pay by hand. Receipts and your card are in Profile → Manage billing.`}
          </p>
          </div>
        );
      case "card":
        // A different card: Stripe's form, same as Manage billing (it becomes the card on file).
        if (adding && !saved) {
          return preview ? (
            <p className="border border-dashed border-border px-4 py-6 text-sm text-muted-foreground">
              Members change their card here with Stripe&rsquo;s secure card form. (Off in the preview.)
            </p>
          ) : (
            <CardSetup onSaved={(msg) => setSaved(msg)} />
          );
        }
        return (
          <div className="flex flex-col gap-3 leading-relaxed text-graphite">
            <p>
              We found your card on file from Geekdom: <span className="tabular-nums">{m.card}</span>.
              {!saved && (
                <>
                  {" "}
                  <button type="button" onClick={() => setAdding(true)} className="text-graphite underline decoration-clay decoration-1 underline-offset-2">
                    Use a different card
                  </button>
                </>
              )}
            </p>
            {saved && <p className="text-sm text-graphite">{saved}</p>}
            {m.other.length > 0 ? (
              <p className="text-muted-foreground">
                You&rsquo;re paying for {m.other.join(", ")} through Geekdom&rsquo;s old system today. The Club team will move that over to your Club membership, timed so you&rsquo;re only ever charged once. Nothing for you to do.
              </p>
            ) : (
              <p className="text-muted-foreground">The Club team will start your Club billing on this card and let you know first. Nothing for you to do.</p>
            )}
          </div>
        );
      case "none":
        return saved ? (
          <p className="leading-relaxed text-graphite">
            {saved} Nothing is charged today — the Club team confirms your start date by email first.
          </p>
        ) : adding && preview ? (
          <p className="border border-dashed border-border px-4 py-6 text-sm text-muted-foreground">
            Members add their card here with Stripe&rsquo;s secure card form — the same one as Manage billing. (Off in the preview.)
          </p>
        ) : adding ? (
          <CardSetup onSaved={(msg) => setSaved(msg)} />
        ) : (
          <div className="flex flex-col gap-3">
            {/* Specific about money: when, how much, and that they'll hear first. */}
            <p className="leading-relaxed text-graphite">Add the card for your Club membership to finish setting up.</p>
            <p className="leading-relaxed text-muted-foreground">
              Nothing is charged today. Your {m.price ? `${m.price} ` : ""}membership starts when the Club team confirms the date — you&rsquo;ll get an email
              first.
            </p>
            {m.stripe ? (
              <Button type="button" variant="outline" className="self-start" onClick={() => setAdding(true)}>
                Add a card
              </Button>
            ) : (
              <p className="text-sm text-muted-foreground">Billing isn&rsquo;t connected on this copy of the site yet, so this step can&rsquo;t be completed here.</p>
            )}
          </div>
        );
    }
  })();

  const title = { team: "You're on a team membership.", complimentary: "Your membership is on us.", paying: "You're all set.", card: "Your billing is in hand.", none: "Your membership." }[m.kind];

  return (
    <section className="flex flex-col gap-6 border border-border bg-bone-light p-6 sm:p-8">
      {preview && (
        <div className="flex flex-wrap items-center gap-3 border border-dashed border-border px-3 py-2.5">
          <span className={cn(MONO.label, "text-graphite")}>Preview as</span>
          <div role="radiogroup" aria-label="Preview a membership case" className="flex flex-wrap">
            {PREVIEW_CASES.map((c, i) => (
              <button
                key={c.label}
                type="button"
                role="radio"
                aria-checked={previewAs === i}
                onClick={() => {
                  setPreviewAs(i);
                  setAdding(false);
                  setSaved(null);
                }}
                className={cn(
                  "-ml-px border px-2.5 py-1 text-xs first:ml-0",
                  previewAs === i ? "relative z-10 border-graphite bg-graphite text-bone" : "border-border text-graphite hover:border-graphite",
                )}
              >
                {c.label}
              </button>
            ))}
          </div>
        </div>
      )}
      <div>
        <h2 className={cn(HEADING.subhead, "text-graphite")}>{title}</h2>
      </div>
      {body}
      <div className="flex flex-wrap items-center gap-4 border-t border-border pt-6">
        {/* REQUIRED: with nothing on file, a saved card first (the staff preview can't save one, so it may go on). */}
        <Button type="button" variant="ink" onClick={onNext} disabled={needsCard}>
          Continue
        </Button>
        <button type="button" onClick={onBack} className="text-sm text-muted-foreground underline underline-offset-2 hover:text-graphite">
          Back
        </button>
        {needsCard && <span className="text-sm text-muted-foreground">Save a card to continue.</span>}
        {preview && m.kind === "none" && <span className="text-sm text-muted-foreground">Members can&rsquo;t continue until they save a card.</span>}
      </div>
    </section>
  );
}

/*
  PEOPLE TO MEET (lib/portal/people-actions.ts) — three members who share
  the topics they just wrote, each one tap from an intro: the first minute
  in the portal ends in a real introduction, which is what the Club
  promises. Launch day, before anyone shares a topic: the newest members.
  "Ask for an intro" finishes the welcome and opens their profile in the
  directory with the intro form open.
*/
function PeopleToMeet({ go, leaving }: { go: (href: string) => void; leaving: boolean }) {
  const [data, setData] = React.useState<{ basis: "topics" | "newest"; people: PersonToMeet[] } | null>(null);
  React.useEffect(() => {
    let live = true;
    peopleToMeet()
      .then((d) => live && setData(d))
      .catch(() => live && setData({ basis: "newest", people: [] }));
    return () => {
      live = false;
    };
  }, []);
  if (!data) return <p className="mt-6 text-sm text-muted-foreground">Finding people you might want to meet…</p>;
  if (!data.people.length) return null;
  return (
    <div className="mt-6">
      <p className="text-sm font-medium text-graphite">{data.basis === "topics" ? "People to meet — you know some of the same things" : "New to the Club, like you"}</p>
      <ul className="mt-3 grid gap-3 md:grid-cols-3">
        {data.people.map((p) => (
          <li key={p.id} className="flex flex-col gap-3 border border-border bg-bone p-4">
            <div className="flex items-center gap-3">
              {p.avatar ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={p.avatar} alt="" width={40} height={40} className="h-10 w-10 shrink-0 object-cover" />
              ) : (
                <span aria-hidden="true" className={cn(MONO.label, "flex h-10 w-10 shrink-0 items-center justify-center bg-graphite text-bone")}>
                  {p.name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase()}
                </span>
              )}
              <span className="min-w-0">
                <span className="block truncate font-medium text-graphite">{p.name}</span>
                {p.headline && <span className="line-clamp-2 text-sm text-muted-foreground">{p.headline}</span>}
              </span>
            </div>
            {p.shared.length > 0 && <p className="text-[13px] text-muted-foreground">You both know {p.shared.join(", ")}</p>}
            <button type="button" disabled={leaving} onClick={() => go(`/portal/directory?m=${p.id}&intro=1`)} className={cn("mt-auto self-start text-left text-sm", LINK_ARROW)}>
              Ask {p.name.split(" ")[0]} for an intro
              <ArrowRight aria-hidden="true" className={ARROW.internal} />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
