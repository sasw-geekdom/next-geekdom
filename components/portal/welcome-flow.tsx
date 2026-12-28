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
import { CONTACT_EMAIL } from "@/lib/site";
import { needsCard, type MembershipCase } from "@/lib/portal/card-rule";

/*
  THE WELCOME FLOW (app/portal/welcome) — five short steps, in the
  member portal's brand: Bone, square, Rubik, a mono step line.

  REQUIRED (Geekdom, November 2026): no skipping. The profile step needs a
  photo, a headline and "About you" (links are optional). proxy.ts keeps
  every other portal page behind it until it's finished.

  A CARD ON FILE IS REQUIRED (lib/portal/card-rule.ts): confirm the one
  Stripe has, change it, or add one — complimentary members too. No price is
  shown. finishWelcome checks it again on the server.
*/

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
const SAMPLE_CARD = { label: "Visa •••• 4242", exp: "08/29", expired: false };
const PREVIEW_CASES: { label: string; m: MembershipCase }[] = [
  { label: "Billed by Coworks", m: { kind: "paying", coworks: true, card: SAMPLE_CARD, canAdd: true } },
  { label: "Card on file", m: { kind: "unbilled", other: [], card: SAMPLE_CARD, canAdd: true } },
  { label: "No card", m: { kind: "unbilled", other: [], card: null, canAdd: true } },
  { label: "Complimentary", m: { kind: "complimentary", label: "DEVSA community", until: "November 19, 2027", card: null, canAdd: true } },
  { label: "Teammate", m: { kind: "team", owner: "Ana Planner", company: "QA Clinic Group" } },
];

export function WelcomeFlow({ member, membership, preview = false, topicSuggestions = [], prefilled = false, startStep = 0 }: Props) {
  const router = useRouter();
  // Back where they stopped — their answers are saved, so starting over at step 1 only felt like it.
  const [step, setStep] = React.useState(Math.min(Math.max(startStep, 0), 3));
  const [leaving, setLeaving] = React.useState(false);
  const [blocked, setBlocked] = React.useState<string | null>(null);
  const [p, setP] = React.useState(member.profile);
  const [photo, setPhoto] = React.useState<string | null>(member.photo);

  async function done(to = "/portal") {
    setLeaving(true);
    setBlocked(null);
    const res = await finishWelcome().catch(() => ({ ok: false, message: "Something went wrong. Try again." }));
    if (!res.ok) {
      // The server says a card is still missing (or couldn't check): back to that step.
      setLeaving(false);
      setBlocked(res.message);
      router.refresh();
      return go(3);
    }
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
      {step === 3 && <MembershipStep membership={membership} plan={member.plan} preview={preview} blocked={blocked} onNext={() => go(4)} onBack={() => go(2)} />}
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

/** Step 4 — what applies to them, and the card on file: confirm it, change it, or add one. */
function MembershipStep({
  membership,
  plan,
  preview,
  blocked,
  onNext,
  onBack,
}: {
  membership: MembershipCase;
  plan: string;
  preview: boolean;
  /** Why the server sent them back here, if it did. */
  blocked: string | null;
  onNext: () => void;
  onBack: () => void;
}) {
  const router = useRouter();
  const [retrying, startRetry] = React.useTransition();
  const [saved, setSaved] = React.useState<string | null>(null);
  const [changing, setChanging] = React.useState(false);
  const [previewAs, setPreviewAs] = React.useState(0);
  const m = preview ? PREVIEW_CASES[previewAs].m : membership;
  const card = m.kind === "team" || m.kind === "unknown" ? null : m.card;
  const missing = needsCard(m) && !saved;
  const form = missing || changing;

  const about = (() => {
    switch (m.kind) {
      case "team":
        return `Your membership is part of ${m.company || `${m.owner}’s team`}, and ${m.owner} handles the billing. Nothing to set up.`;
      case "unknown":
        return "We couldn’t load your billing just now. Everything you’ve entered is saved. Try again in a moment.";
      case "complimentary":
        return `Your membership is complimentary${m.until ? ` until ${m.until}` : ""}, courtesy of ${m.label}. ${
          m.until ? "We keep a card on file so it carries on without a gap. Nothing is charged before then, and we’ll email you before it ends." : "We keep a card on file for every member. Your membership isn’t charged to it."
        }`;
      case "paying":
        return m.coworks
          ? "This is the card for your membership. Nothing changes today: your billing stays as it is, through Coworks. The Club team will let you know before that changes, and you’re never charged twice."
          : "This is the card for your membership. It renews monthly, with nothing to pay by hand.";
      case "unbilled":
        return m.other.length
          ? `You’re paying for ${m.other.join(", ")} through Coworks, and nothing changes today. This card is for your Club membership. The Club team will let you know before it’s used, and you’re never charged twice.`
          : "This is the card for your membership, so payments take care of themselves. Nothing is charged today. The Club team will email you before your billing starts.";
    }
  })();

  const title =
    m.kind === "team"
      ? "You're on a team membership."
      : m.kind === "unknown"
        ? "Your membership."
        : form
          ? card?.expired
            ? "Your card has expired."
            : card
              ? "Change your card."
              : "Add your card."
          : saved
            ? "Your card is saved."
            : card
              ? "Is this still the right card?"
              : "Your membership.";

  const body = (
    <div className="flex flex-col gap-5">
      {blocked && missing && (
        <p role="alert" className="text-sm text-geekdom-red">
          {blocked}
        </p>
      )}
      <p className="max-w-xl leading-relaxed text-graphite">{about}</p>
      {saved && !changing ? (
        <p role="status" className="border-l-2 border-clay pl-3 text-graphite">
          {saved}
        </p>
      ) : (
        card && (
          <dl className="grid grid-cols-[8rem_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
            <dt className="text-muted-foreground">Plan</dt>
            <dd className="text-graphite">Club · {plan}</dd>
            <dt className="text-muted-foreground">Card on file</dt>
            <dd className="tabular-nums text-graphite">
              {card.label}
              <span className="text-muted-foreground">
                {" "}
                · {card.expired ? "expired" : "expires"} {card.exp}
              </span>
            </dd>
          </dl>
        )
      )}
      {form &&
        (preview ? (
          <p className="border border-dashed border-border px-4 py-6 text-sm text-muted-foreground">
            Members enter their card here in Stripe&rsquo;s secure form, and can&rsquo;t continue until it&rsquo;s saved. (Off in the preview.)
          </p>
        ) : (
          <CardSetup
            onSaved={(message) => {
              setSaved(message);
              setChanging(false);
              // The page re-reads the card, so leaving this step and coming back still shows it.
              router.refresh();
            }}
          />
        ))}
    </div>
  );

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
                  setChanging(false);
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
        {/* One main button at a time: while the form is open, that's its own "Save card". */}
        {m.kind === "unknown" ? (
          <Button type="button" variant="ink" disabled={retrying} onClick={() => startRetry(() => router.refresh())}>
            {retrying ? "Trying…" : "Try again"}
          </Button>
        ) : (
          (!form || preview) && (
            <Button type="button" variant="ink" onClick={onNext}>
              {card && !saved && !form ? "Yes, use this card" : "Continue"}
            </Button>
          )
        )}
        {card && !form && m.kind !== "team" && m.kind !== "unknown" && m.canAdd && (
          <button type="button" onClick={() => setChanging(true)} className="text-sm text-graphite underline decoration-clay decoration-1 underline-offset-4">
            Use a different card
          </button>
        )}
        {changing && !missing && (
          <button type="button" onClick={() => setChanging(false)} className="text-sm text-graphite underline decoration-clay decoration-1 underline-offset-4">
            Keep the card on file
          </button>
        )}
        <button type="button" onClick={onBack} className="text-sm text-muted-foreground underline underline-offset-2 hover:text-graphite">
          Back
        </button>
        {m.kind === "unknown" && (
          <span className="text-sm text-muted-foreground">
            Still stuck? Email{" "}
            <a href={`mailto:${CONTACT_EMAIL}`} className="text-graphite underline decoration-clay decoration-1 underline-offset-2">
              {CONTACT_EMAIL}
            </a>
            .
          </span>
        )}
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
