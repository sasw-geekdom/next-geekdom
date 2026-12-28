import { redirect } from "next/navigation";
import { requireMember } from "@/lib/auth/session";
import { isAdmin } from "@/lib/auth/roles";
import { getMemberByEmail } from "@/lib/admin/queries";
import { stripeConfigured } from "@/lib/stripe/billing";
import { autoLink } from "@/lib/stripe/link";
import { compDate } from "@/lib/perks";
import { membershipCase } from "@/lib/portal/membership-case";
import { planOf, type Audience } from "@/lib/membership";
import { PortalPage } from "@/components/portal/portal-page";
import { WelcomeFlow } from "@/components/portal/welcome-flow";
import { listDirectory, topicsInUse } from "@/lib/directory";
import { prefillFromApplication } from "@/lib/application-prefill";
import { withStarters } from "@/lib/topics";
import { termsCurrent } from "@/lib/terms";
import { currentTermsVersion } from "@/lib/terms-server";

export const metadata = { title: "Welcome" };

/*
  WELCOME — the first sign-in (the dashboard sends a member here until
  they finish or put it off). Two steps, then on to the portal:

    1. YOUR PROFILE   photo, headline, bio, links — how members find them
    2. YOUR MEMBERSHIP what applies to them, said plainly, without a price
                       (lib/portal/membership-case.ts):
         team          on someone's Team membership — the owner pays
         complimentary a perk tag (DEVSA community) — until <date>
         paying        a Club subscription — "you're all set"
         card          a card on file, no Club billing yet (most Coworks-
                       era members) — the Club team starts it, timed so
                       nobody is charged twice
         none          nothing on Stripe — add a card now, or later from Profile
         unknown       Stripe couldn't be read — says so, asks for nothing

  Before deciding, it LINKS them to their Stripe customer by email
  (lib/stripe/link.ts) if they aren't linked — read-only on Stripe.
  Nobody is charged here: adding a card only saves it.
*/
export default async function WelcomePage() {
  const user = await requireMember();
  let member = await getMemberByEmail(user.email);
  // STAFF WITHOUT A MEMBERSHIP get a PREVIEW (until launch everyone walks
  // through this for feedback — WELCOME_EVERY_SIGN_IN): sample profile,
  // saving off, and a switch to view each membership case.
  if (!member) {
    if (!isAdmin(user)) redirect("/portal");
    return (
      <PortalPage
        compact
        eyebrow="Welcome · staff preview"
        title={`Welcome to Geekdom, ${(user.name ?? "").split(" ")[0] || "there"}.`}
        notice="You're on the Geekdom team, so this is a preview of what members see at first sign-in. Nothing you enter here is saved."
      >
        <WelcomeFlow
          preview
          topicSuggestions={(await suggestedTopics())}
          member={{ name: user.name ?? "Geekdom team", photo: null, plan: "Solo", profile: { headline: "", role: "", company: "", audience: "", askMeAbout: [], lookingFor: "", bio: "", website: "", linkedin: "", listed: true }, termsAgreed: false }}
          membership={{ kind: "complimentary", label: "DEVSA community", until: compDate(new Date(new Date().getTime() + 365 * 86_400_000).toISOString()) }}
        />
      </PortalPage>
    );
  }

  // Finished the welcome already, and only the TERMS changed (a new version
  // published from the admin): one short page, not the whole flow again.
  if (member.onboarding.welcomedAt && !termsCurrent(member.terms, await currentTermsVersion())) redirect("/portal/terms");

  if (stripeConfigured() && !member.stripeCustomerId && !member.teamOwnerId) {
    const linked = await autoLink(member);
    if (linked) member = (await getMemberByEmail(user.email)) ?? member;
  }

  const plan = planOf(member.plan);
  const membership = await membershipCase(member);

  const p = member.profile;
  // A draft from their application for anything still empty (lib/application-prefill.ts).
  const current = {
    headline: p?.headline ?? "",
    bio: p?.bio ?? "",
    website: p?.website ?? "",
    linkedin: p?.linkedin ?? "",
    company: p?.company || member.company || "",
  };
  const prefill = await prefillFromApplication(member, current);
  // RESUME: the first step whose answers aren't SAVED yet (a prefill from the application isn't saved).
  const termsAgreed = termsCurrent(member.terms, await currentTermsVersion());
  const step1 = Boolean(member.photo && p?.headline?.trim());
  const step2 = step1 && (p?.bio?.trim().length ?? 0) >= 20 && (p?.askMeAbout?.length ?? 0) > 0;
  const startStep = !step1 ? 0 : !step2 ? 1 : !termsAgreed ? 2 : 3;
  const start = prefill?.fields ?? current;
  return (
    <PortalPage compact eyebrow="Welcome" title={`Welcome to Geekdom, ${member.name.split(" ")[0]}.`}>
      <WelcomeFlow
        member={{
          name: member.name,
          photo: member.photo,
          plan: plan.name,
          profile: {
            headline: start.headline,
            role: p?.role ?? "",
            company: start.company,
            audience: (p?.audience ?? "") as Audience | "",
            askMeAbout: p?.askMeAbout ?? [],
            lookingFor: p?.lookingFor ?? "",
            bio: start.bio,
            website: start.website,
            linkedin: start.linkedin,
            listed: p?.listed !== false,
          },
          termsAgreed,
        }}
        startStep={startStep}
        membership={membership}
        topicSuggestions={await suggestedTopics()}
        prefilled={Boolean(prefill)}
      />
    </PortalPage>
  );
}

/** The topics members already use, for the "Ask me about" suggestions — never fails the page. */
async function suggestedTopics(): Promise<string[]> {
  const members = await listDirectory().catch(() => []);
  return withStarters(topicsInUse(members).map((t) => t.topic));
}
