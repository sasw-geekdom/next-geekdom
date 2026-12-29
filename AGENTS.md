<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

The parts that actually diverge here are routing, caching/revalidation, server
actions, config, and proxy. Read the guide before touching those; a Tailwind
class or copy change doesn't need one.

## What Geekdom is, and what the homepage is for

**Geekdom is a convening institution, not a membership product.** It runs the
Club and the Studio — the two things you can join — and it also operates
LaunchSA for the City of San Antonio, runs San Antonio Startup + Tech Week,
helped create the Accelerate South Texas fund, and sits on the regional team
for MIT REAP. That work lives in `ECOSYSTEM` in [lib/site.ts](lib/site.ts), and
the `role` field on each entry is required: **never flatten these to
"partner"** — operating something for the City and being invited into MIT's
cohort are different claims. Geekdom's /about copy confirmed three of the four
verbs in their own words (operate LaunchSA, run Startup Week, helped create
Accelerate South Texas — the last corrected from "backed by"); MIT REAP's
"sits on the regional team" is still ours.

**The homepage answers "what is Geekdom in 2026", not "what replaced
coworking."** Its old spine argued one point — that one membership is worth
$100 — across seven of ten sections. The current spine, in
the source copy's order, is: one claim → the Club → the Studio → this month
in the Club → the 2011 origin → the portfolio → one ask. The price and the
benefit list belong on `/club`; don't move them back.

**The convening section ("What we are", rendering `ECOSYSTEM`) is off the
homepage at Geekdom's request.** Don't put it back unasked. `ECOSYSTEM` still
feeds the footer's "Beyond the club" column, so the `role`
rule above still applies.

**"Why there's an application" is off the homepage too**, and Geekdom was
explicit: "I definitely don't want to talk about why an application." They
may want something else in that slot — ask, don't fill it.

**"This month in the Club" is edited in the admin** (Site content → **Events**, `/portal/admin/events` — named for what staff manage, not the section; "This month" read as a monthly page),
the `events` collection), with `THIS_MONTH` in [lib/site.ts](lib/site.ts) as
its fallback — see "Member portal and admin" below. Rows leave the site when
their event ends. **Luma is not connected to the app and won't be** (Geekdom's
call): the calendar lives on Luma and the site only links to it
(`LUMA_CALENDAR_URL`). The API client, the admin's read-only Luma list and
the sample events were deleted — don't rebuild them.

- **The Club and the Studio sit side by side as two panels, with no
  photographs** — `Offering` in the homepage. Geekdom found the old
  copy-beside-photo sections "too standard and basic" and too photo-heavy, and
  asked for the two offerings next to each other so the split reads at a
  glance. The grounds carry it (Bone with a hairline / Graphite). On hover
  the panel's NEXT TONE wipes in — Bone → Bone Light, Graphite → Graphite
  Soft — from whichever edge the pointer entered and out through the edge
  it leaves (`OfferWipe`, 700ms), BEHIND the type, which never changes
  color; the CTA arrow steps 4px and the other panel's type recedes to 60%.
  It replaced a full inversion (the opposite ground plus an inverted copy of
  the type), which Jesse found "still overly distracting" — don't bring the
  inversion back. Don't put photographs back in these panels.
- **Never imply a pathway from the Club to the Studio.** The homepage had a
  "How the two fit together" section arguing exactly that — membership as the
  on-ramp, the Studio as where it leads — and Geekdom removed it: "We don't
  want to ever indicate that there is some clear pathway from Club to
  Studio." Don't rebuild it or fold its argument into another section.
  `/club` and `/studio` still carry versions of the claim ("One is the
  on-ramp…", "most Studio relationships start there") and are pending review.
- **The origin is "Geekdom started with an email"** (Graham Weston, 2009 —
  Geekdom opened in 2011, which is what "Since 2011" counts from), not
  "the desk was never the point." The second is the members letter's line — it
  is about what Geekdom *stopped* doing, and it belongs on `/whats-changing`,
  addressed to people who had a desk. On the homepage it apologizes for
  something the reader never knew existed.
- **`PartnerRow` is off the homepage and stays off.** See the note at the top
  of [partner-row.tsx](components/site/partner-row.tsx). `PortfolioWall` holds
  that slot now: Geekdom's own output rather than borrowed logos.
- **`POSITIONING` is the h1**, sliced for its Clay accent so the two can't
  drift. The close is "Building something?" and Apply, nothing else —
  Geekdom asked for it that way, retiring `HOOK` from the page and the
  second "Come to an event first" CTA.

## Photography

**Every photograph goes through the brand grade — never add one to
`public/photos/` directly.** Geekdom asked for "the same treatment for
cohesion based on the Photography section of the brand guide" (section 06:
slightly warm, slightly desaturated, Bone highlights, Graphite shadows, ~30%
black and white). [scripts/grade-photos.mjs](scripts/grade-photos.mjs) does
it per photograph toward one shared target:

- **Originals live in `photos/originals/`** (not served, never edited).
  `pnpm photos:grade` writes the graded copy to `public/photos/` under the
  same name, which is what `lib/photos.ts` imports. A new photo: drop the
  original in, run the script, import it as usual.
- **Tune the constants and re-grade everything from source**; never grade a
  graded file. The script's header says which guide line each constant is.
- **Black and white is a list in the script** (`BLACK_AND_WHITE`), chosen by
  the guide's criteria — spotlights, ceremonial moments, profiles. Keep it
  near 30% of the library as photos are added.
- Before it existed the library's saturation ranged 7x and its warmth from
  cool to very warm; after, the color frames' saturation spread fell from
  0.08 to 0.03 and warmth from 16 to 5 (standard deviation).
- **The grade is one function, [lib/photo-grade.mjs](lib/photo-grade.mjs)**,
  shared by the script and the `/since-2011` wall's sync
  ([gallery-sync.ts](lib/gallery-sync.ts)), which grades each archive photo
  at 900px as it builds the thumbnail. The wall has its own
  `BLACK_AND_WHITE` (77 of 256, 30%; keep it there as photos are added) and a `GRADE_KEY` — bump it when the grade
  changes and the next sync rebuilds every thumbnail under a new URL. On the
  archive's 32 color frames the spread halved (saturation sd 0.13 → 0.08,
  warmth 28 → 15) — looser than the library, because the caps stop short on
  the four purple-lit frames. Moving the grade into the module re-graded the
  library byte-identical.

**Photos have square corners — no rounding, 90 degrees, Geekdom's request.**
`Photo` carries none, and neither does any other image frame (video poster,
event cards, the memory-lane wall, admin thumbnails). Don't add `rounded-*`
to anything that holds a photograph.

Every frame in [lib/photos.ts](lib/photos.ts) was shot on the third floor —
**except the three Studio ones, deliberately.** `brianWhiteboard` is the EIR at
a whiteboard with a founder (currently unused — see below), `brianPortrait` is his
headshot, and `openlaneTeam` is a backed company's founders at their own
whiteboard — the `/studio` hero.

The "same floor" rule exists because the site's claim about the CLUB is that it
is this specific room. **The Studio is not a room-based product** — what it
sells is six to twelve months of one person's attention — so a photograph of
that person working, or of a company he backed, is more on-point than the floor
neither of them may be standing on. Scope the rule to Club imagery; don't apply
it to Studio.

**`brianWhiteboard` cannot be a full-bleed hero, and it has been tried.** The
camera original is 1200x802 where the library is 1600px, so it covers a 600px
slot at 2x and nothing near the ~2380 device px a bleed wants. `openlaneTeam`
won that comparison on resolution — the numbers are in
[lib/photos.ts](lib/photos.ts). It is the right frame for the homepage's
~460px Studio slot, where its 1.496 aspect is the 3:2 to within a rounding
error.

**Use the camera original, never an upscale.** An AI upscale of this frame
shipped for a while and rewrote the whiteboard behind him from "Brian
Sierakowski" to "Brian Siiewkowski" — more legible than the real handwriting,
on the one section that names him in copy three lines away. It also carried a
C2PA manifest from Google on the homepage of a brand whose guide says "Real
people, named. No stock." The original (NIKON D3100, 2 February 2015) is in
the repo now, in `photos/originals/`. `grahamNick` is the other upscale in this file; treat it the
same way if an original turns up.

## The two engines

Geekdom runs **the Club** (an application-based members' club, `/club`) and
**the Studio** (a venture layer that backs 4–6 founders a year, `/studio`).
The nav names exactly those two plus Apply, and that is the change the Geekdom
team asked for — everything else lives in the footer.

- **`/membership` is now `/club`** and 308s there ([next.config.ts](next.config.ts)).
  Don't reintroduce the old path.
- **The Studio has no open application.** Founders are scouted and invited.
  Never add an apply CTA to `/studio`, and never describe it as an accelerator
  or a cohort — the brand guide lists "accelerator" among the things Geekdom
  explicitly is not.
- **Studio facts live in `STUDIO`, `STUDIO_CRITERIA`, `STUDIO_PARTNERS` and
  `PORTFOLIO`** in [lib/site.ts](lib/site.ts). These are the terms of a live
  fund — check size, MRR floor, founders per year — so they are transcribed,
  not rounded, the same rule `MILESTONES` carries.
- **`/the-floor` is gone**, 308ing to `/club`. Half of it duplicated this site
  — it rendered `BENEFITS` a third time under "What's in the room", and its
  rhythm section repeated the events calendar. Its photography moved into
  the Club's clubhouse section and its wayfinding to `/contact`, which is what
  makes the deletion free:
  the page was expendable, the content was not. **Don't rebuild it.** A
  standalone page about the floor is a coworking-era argument — "look at our
  space" is how a coworking company sells — and the 2026 position is that the
  desk was never the point.
- **The address, the Maps link and the elevator line live on `/contact`.**
  They sat on `/club` as a stopgap and moved when `/contact` was built; the
  membership card keeps a one-line address. Don't put wayfinding back on
  `/club`.
- **`/events` and `/faq` are gone, at Geekdom's request** — neither is in
  `Source Copy v1`'s sitemap. `/events` (and every `/events/*`) 307s to the
  Luma calendar, `/faq` 308s to `/club` ([next.config.ts](next.config.ts)).
  The calendar is Luma's job; the homepage's "This month in the Club" links
  there. Don't rebuild either page without a spec from Geekdom.
- **`/club` does not lead with the price.** The order is the source copy's —
  the rhythm, the clubhouse, who's in the room, who it's for, then Membership,
  where the price sits in the membership card — not the headline, which is
  just "Application-based." Geekdom asked that nothing feel salesy, and at
  headline size the figure was the largest price on the site. Don't move the figure back into
  the hero: leading with the fee makes it a pricing page, and a pricing page
  asks "is it worth $100?" before the reader has anything to weigh it against.

  **The page tells a story and the order is the story**: the problem, the room,
  the rhythm, the clubhouse, who is in it, the bar, the price, how to start. The hero opens on `CLUB` in [lib/site.ts](lib/site.ts) — the
  same three beats the homepage's Club section reads, so the two cannot drift.

- **`/club` ends on "Host an event" — for COMPANIES, à la carte, no
  membership needed** (Geekdom's ask): offsites, planning days, workshops,
  client events, and one plain line that it's company events only, not
  private parties. It sits AFTER Membership, like /studio's corporate
  partner after the founder path — a second audience, after the story.
  No capacities or rates: none are sourced, so the form asks instead.

- **`/club` does not route anyone to the Studio.** It used to end on "The
  other engine" — "One is the on-ramp. The other is where it leads." — and
  that is the pathway Geekdom said never to imply, so it went. The Studio is
  in the nav and beside the Club on the homepage. Likewise `/studio` carries
  no "Apply to the Club" control.
- **`BENEFITS` is Geekdom's ten, in their order, titles only**, and renders
  once on `/club` under "What's included". Geekdom replaced the letter-derived
  list outright and dropped the descriptions ("too text heavy"). Don't
  reorder, add to, or re-describe it. "A good fit" beside it stands alone —
  "Not the right fit right now" came off at their request.
- **Startup Bootcamp and the Community Fund are LIVE**, under the Studio. An
  earlier version of `lib/site.ts` and `/llms.txt` said all four of the
  one-pager's programs were legacy. Only the Incubator and the
  Pre-Accelerator are.

## The easter egg

`/since-2011` is a throwback page; its door is the classic **Geekdom**
wordmark in the footer's copyright line. Ported from the sibling `next-sasw` repo, where the
same page runs as "15 years of Geekdom".

**Three ways in, and only three.** The footer's classic wordmark (the egg
itself; it was off while the wall was empty, at Geekdom's request); a
"Since 2011" photo strip on the member dashboard, because the people in the
photographs are largely the Club (hidden until the wall has photos); and
one line on the 404 page — "You found an old link. We kept the photos." —
because the ~600 coworking-era URLs that 404 on purpose bring exactly the
people who came looking for the old Geekdom. None of them is in the nav. The 404 itself is /apply's shape —
eyebrow, Section-H1, arrow links, the archive line in Fraunces past a
hairline — not a CrownPage: no crown rail, no red button.

**/since-2011 opens on photographs and closes on a request for more.** The
hero sizes to its content (wordmark ≤448px, one mono line) so the wall
starts inside the first screen down to 1280×720; the wall's heading is
sr-only for the same reason. Every frame opens the viewer — a native
`<dialog>` in Graphite (`.lightbox`), ←/→, Escape, focus back on the frame,
`data-lenis-prevent` — showing the sync's 1800px `large` copy, graded once at
that size with the thumbnail cut from it. The close is "Were you there?"
→ a mailto to club@ for photos, with Apply as an arrow link: the people
reading this page are mostly alumni, and the archive's early years are thin.

**Blob keys are the MD5 in hex** ([gallery-sync.ts](lib/gallery-sync.ts)).
Storage's `md5Hash` is base64, and used raw as a path it put a "/" in one
key in five and made `since-2011//…` for one photo, which Blob refused —
that photo never reached the wall. next-sasw's copy of this code has the
same bug.

- **Deliberately out of the sitemap and out of the nav.** An easter egg that
  ranks in search has stopped being one. It is still indexable and has a
  canonical, so a link someone shares works.
- **The count and the route are evergreen.** The heading computes from
  `FOUNDED_YEAR`, and the path is `/since-2011` rather than `/15-years` —
  which is true for exactly one year.
- **The photo wall reads a Firestore manifest, not Storage.** Originals go in
  the `since-2011/` Storage folder (its first 46 were copied from next-sasw's
  `15-years/`, the same wall's source there; 210 more are Wayback Machine
  recoveries of geekdom.com's old uploads, named `YYYY-NNN-…` by upload
  year, and Geekdom's `og-geekdom` set — all perceptually deduplicated
  against the wall and the library first); the admin's **Photo wall** screen resizes
  them to WebP and publishes to Vercel Blob
  ([lib/gallery-sync.ts](lib/gallery-sync.ts)). A run is capped at 40 photos so
  a first batch can't blow the request timeout — the UI says to run it again.
  Needs `BLOB_READ_WRITE_TOKEN`; without it the page renders its empty state
  rather than failing.
- **`motion` is here for this page only.** Besides `lenis` (the site-wide
  scroll glide, below), it is the only animation dependency in a repo that
  otherwise does everything in CSS keyframes and IntersectionObserver, and it
  earns it for one effect: a scroll-linked
  parallax that differs per element. Don't reach for it elsewhere — check
  whether CSS does the job first.
- **`useReducedMotion` in [lib/use-reduced-motion.ts](lib/use-reduced-motion.ts),
  never motion's.** Motion's reads `matchMedia` during render and returns
  `true` on the client's first pass for anyone with the setting on, so any
  branch on it produces a hydration mismatch. Ours uses
  `useSyncExternalStore` with a `false` server snapshot. The full account is in
  that file.
- **The door wears the CLASSIC wordmark**
  ([geekdom-classic.svg](public/brand/geekdom-classic.svg)) — Geekdom's
  original light humanist mark with the spiky crown over the "d", not the
  condensed slab lockup in the navbar. That is the joke: a door to a fifteen-
  year retrospective wearing the logo those years were spent under. It is a
  SECOND wordmark on a site whose guide has one, so it is contained
  deliberately: one instance, 16px, in the quietest line on the page, and
  historical by nature rather than a variant of the current mark. Don't use it
  anywhere else. It ships flattened to Bone because an `<img>` can't take
  `currentColor`, and it's an `<img>` because the footer renders on every route.
- **The hero wordmark is flat Geekdom Red** — `.geekdom-mask` filled with the
  token. It was a WebGL shader flowing color through the mark, which the guide
  bans; see the marks rule under Design system.

## /apply

- **The header and opening are the source copy, verbatim:** "Apply to
  Geekdom.", the Fraunces line "Membership is by application. We respond
  within two weeks.", and one paragraph ("about ten minutes"). No price and no
  explanation of why there's an application — Geekdom asked for neither.
- **/apply asks GEEKDOM'S OWN QUESTIONS, word for word** —
  [lib/application-questions.ts](lib/application-questions.ts), in the
  wording of GEEKDOM'S TYPEFORM (what geekdom.com's "Start application"
  opened before launch — checked against the live form, December 2026;
  four questions had been the shorter Airtable column names: city,
  shipped, links, other communities). The Airtable import reads its CSV by
  the COLUMN names, so imported and new applications land in the same
  fields: first
  and last name, phone, city, LinkedIn or personal site, how they heard,
  the one-sentence brag, what they're building, what they've shipped in
  90 days, links, "which best describes you" (a checkbox group — Geekdom's
  nine options verbatim, commas and all), why Geekdom, what they'll give
  back, the next 6 months, other communities, anything else, and "I'm a
  current Geekdom member" (stored as `formerMember`). Ours on top: the plan
  picker and Company (required for Team and Enterprise).
- **Applications are ours again, end to end** (November 2026). Geekdom moved
  off Typeform and Airtable and runs the whole review in the admin. /apply
  is the heading and ONE red "Start application" button that opens
  [apply-takeover.tsx](components/forms/apply-takeover.tsx): the whole
  viewport, one question at a time — the Typeform experience Geekdom
  liked, on our own form (Enter moves on, Shift+Enter is a new line,
  letters pick a choice; closing keeps the answers for the visit; the
  cursor starts on the PICKED choice, or on the group when none is, so
  Enter never ticks an answer by accident). It posts to
  [/api/apply](app/api/apply/route.ts): saved for research, a
  "we have your application" email to the applicant, a "new application"
  email to `APPLICATION_REVIEW_EMAILS` (Monica; falls back to
  `TEAM_NOTIFY_EMAILS`).
- **A COMPANY DOESN'T APPLY — IT STARTS A CONVERSATION** (Leslie's spec, Dec
  17 2026; Geekdom confirmed Dec 28; [lib/leads.ts](lib/leads.ts)). The
  first question on /apply is Solo, or **Team or Enterprise** (ONE choice:
  most companies can't tell which they are). Solo is the application.
  A company gets three short screens
  ([company-steps.tsx](components/forms/company-steps.tsx)) — about you,
  your organization, what you're looking for; mostly picks, no essays —
  posted to /api/inquiries as kind `team`. /api/apply refuses Team and
  Enterprise. The submitter is told "within 2 business days" (the spec's
  line; Solo's is two weeks), club@ gets it (`LEADS_NOTIFY_EMAILS`), and
  Slack #club-ops once `SLACK_CLUB_OPS_WEBHOOK_URL` is set
  ([lib/slack.ts](lib/slack.ts); only the live site posts).
  - **It's worked as a LEAD, not decided**: Reviews → Team & Enterprise.
    Status (New · Contacted · Call booked · Proposal sent · Won · Lost ·
    Not a fit), owner (anyone with admin access), tier, next-step date,
    value, notes, in one card with one Save (`saveLead`, only changed
    fields). NOTHING THERE EMAILS THE COMPANY. The page opens on "Open", a
    to-do order: new first, then by next step.
  - **The tier is suggested** (`suggestTier`): Enterprise at 201+ people,
    $25K+, or Studio dealflow; stored only when staff override it.
  - **Won doesn't create the account**: Management gets "Add them as a
    member" with the form filled in, then starts billing from the record.
    No self-serve $500 payment link for a new Team any more.
  - `utm_*` tags are kept for the visit ([lib/utm.ts](lib/utm.ts)) and
    saved with the inquiry, with the page it was sent from.
  - The INDUSTRY list is ours until Geekdom sends one. The spec says 18
    fields, 12 required; its tables list 16 and 11, which is what's built.
- **Three plans, one application** (`PLANS` in [lib/membership.ts](lib/membership.ts)):
  Solo ($100), Team ($500 for up to 10 — Geekdom, November 2026; it was
  $200), Enterprise (no listed price; a custom amount set per account). The form opens on
  Solo or Team/Enterprise (`/apply?plan=team` or `enterprise` preselects;
  /club's plan rows link that way). Figures come from `PLANS`,
  never typed. `MEMBERSHIP_PRICE_CENTS` is still the Solo price, for the
  single-price surfaces (terms, structured data, the billing mock).
- **The review is RESEARCH, then the TEAM'S decision** (Geekdom, November
  2026; [lib/admin/actions.ts](lib/admin/actions.ts), `moveApplication`):

      initial_review ─send to the team─▶ team_review ─approve─▶ approved
       (Research)  └─obvious no──▶ declined ◀──decline──┘   ban: anywhere, no email

  **Research is not a decision.** It's Monica's step (any staff can act, so
  nothing stalls when she's away): she looks the applicant up and writes
  it up for the team — rich text, the Field Notes allowlist, stored as a
  JSON string on `research` with a RECOMMENDATION (Approve / Decline /
  Unsure — discuss; [lib/application-research.ts](lib/application-research.ts)).
  The stored status keeps the name `initial_review`; only labels say
  Research. "Send to the team" REQUIRES a write-up (the template's
  headings alone don't count) and a recommendation, checked on the server.
  She can stop an obvious no, but a decline from research REQUIRES a
  written reason (≥10 characters), kept in the history as "declined at
  research" — the record the team can check later.
  - **The team decides in a meeting of 3–4 staff**, from the application
    page: the write-up sits ABOVE the answers with its recommendation and
    a "Links shared" list of every link in it (empty template sections
    are hidden when reading). The Team review tab is the meeting's agenda,
    with a Recommendation column. The decision note is a "Meeting note".
    The write-up stays editable while it's with the team and closes once
    decided. Saving it is logged as THAT it changed, never its text.
  - **Read left, write right; one job per card, so no label repeats**
    (Jesse: "Research" in both columns was confusing, and the answers
    sat buried under the write-up). The CENTRE is the application —
    "Who they are" first. The SIDE column
    (wider on this page, and it stays in view) goes READ OR WRITE, THEN
    ACT (Jesse, December 28, 2026): the **Write-up** first, then
    details, history and Ban as a quiet link; under them, PINNED in its
    own space so it's always in view ([side-column.tsx](components/admin/side-column.tsx)
    — floating over the write-up, it hid the line being typed), **Next
    step** in research (who has it, "Send to the team", ONE line saying
    what's missing, a quiet "Decline as an obvious no…" that opens the
    required reason) or **Team decision** with the team (what they'll pay,
    a meeting note, Approve and Decline side by side; picking one says
    exactly what it does and asks once more). The progress line and the
    checklist came off as repeats. Decided applications have nothing
    pinned: what's left to do comes first, then the write-up. The stage itself is only the header's status marker. Messages
    show beside the control that caused them.
  - **There's no separate staff-notes box.** The old notes (Airtable's,
    mostly) WERE the write-ups, so an application with notes and no
    write-up opens its Write-up with them ("From the earlier staff
    notes", links kept — `notesToDoc`); saving stores it as a write-up.
  - **The write-up starts blank** with a one-line prompt. A Who they are ·
    What I found · Concerns template was tried and dropped (Jesse); if
    Monica settles on a format, that becomes the template.
  - **The team email is a pointer, not the write-up** — who, the
    recommendation, a link. Notes about a person stay on the application,
    not in inboxes. ([research-note.tsx](components/admin/research-note.tsx)
    is the editor and the read view; `ResearchProvider` wraps the page so
    "Send to the team" saves unsaved work first.)
  - Approve sends the congratulations: Solo/Team get their
    Stripe payment link in it ("pay, then portal" — they become members when
    the webhook confirms payment, then sign in and fill in their profile);
    ENTERPRISE IS A MEMBER AT APPROVAL (record + login created, terms agreed
    off the site) and the email links straight to sign-in. While Stripe isn't
    connected, the email says the payment link follows and staff use "Send
    payment link" once it is. Either decline sends the applicant a kind no.
  - **APPROVE SAYS WHAT THEY'LL PAY** (December 2026 — Jesse: a promised
    free membership "should be part of the application workflow", not a
    warning in an email). The Team decision card has "What they'll pay":
    the plan's price, or a complimentary tag from Tags & perks (DEVSA
    community). Picked, there's NO payment link: `addCompMember` makes them
    a member at approval with the tag's free period running (applyPerks),
    and `applicationApprovedCompEmail` says until when. Someone whose free
    period on that tag already ended is refused. `comp` on the application
    keeps it out of the unpaid list and the reminder. Management only.
  - **An Airtable application approved HERE is an ordinary approval**
    (`approvedInAirtable` in lib/application-research.ts): only the ones
    approved back in Airtable read as "Member" with nothing owed. The rest
    get a link, are waited on and reminded. "Send payment link" refuses
    anyone who is already a current member.
  - **Who's researching** (December 2026): "Pick it up" / "Take it over" /
    "Hand it back" in the Next step card (`pickUpResearch`,
    `handBackResearch`; `researcher` on the application) — every admin,
    logged; saving the first write-up picks it up. The Research tab's
    Progress reads "Picked up · Monica, today" until there's a draft.
  - **Approved but unpaid** (December 2026): a daily cron
    ([payment-reminders](app/api/cron/payment-reminders/route.ts),
    vercel.json, 9:30 AM Central, CRON_SECRET-gated) emails an /apply
    Solo/Team approval ONCE, 7+ days after its payment link, with a FRESH
    link (`paymentReminderEmail` — checkout links expire); skips approvals
    made in Airtable, complimentary, Enterprise, anyone already a member, and any copy that can't
    take payment (view-only). The Approved tab reads "Waiting 9 days ·
    reminded"; the Overview's unpaid row gives the oldest wait.
  - **Every move is checked in a transaction** against the table of
    allowed starting statuses, so a double click or two staff at once can't
    send two emails; emails, Stripe and member creation run after the
    commit and never undo it.
  - **Banned**: no email. A later application from that address is saved
    straight to Banned, staff aren't notified, and the applicant gets the
    ordinary "we have it" email — nothing tips them off. Reopen undoes it.
  - **Old statuses are read, never written**: "new"/"reviewing" read as
    research, "waitlisted" as declined (`normalizeApplicationStatus`).
  - The list is stage tabs with counts, filtered after one read (a status
    filter + date sort would need a composite index), with Vercel's list
    conventions: ONE "Applicant" cell — name, flags ("Current member";
    "From Airtable" only when the view mixes sources), and their
    one-sentence PITCH beneath (email is in search and on the page) —
    Plan, City, a PROGRESS cell whose question changes with the tab
    (Research: Not started / Earlier notes / Draft · who, when / Ready;
    Team review: the recommendation; Approved: Member / Paid / Payment
    link sent / Waiting on payment; Declined: at research or by the team
    — a Recommendation column alone sat empty through the migration), and
    WAITING (days since applying; these tabs open LONGEST WAIT FIRST,
    or the overdue ones sat at the bottom) on the open
    tabs — red past /apply's two-week promise, ONLY for /apply applicants
    (Airtable imports never got that promise; during the migration every
    one would be red — the Overview's overdue count follows the same
    rule). SEARCH (`?q=`, name/email/company/city, components/admin/
    table-search.tsx) sits beside the tabs; the header's totals ignore it.
    "Describes themselves" came off the table (cut to a few words it
    helped no one choose); it's on the application. The detail page shows
    the plan and the full history — each step, who, when, and its note.
- **The emails are in [application-templates.ts](lib/email/application-templates.ts)**,
  on the member emails' brand (Bone, square, the red wordmark, Graphite
  buttons). The old rounded-corner application templates were deleted.
  Never the generosity line in a decline — said to someone being turned
  away it reads as a verdict.
- **`EMAIL_REDIRECT_TO` is the test safety**
  ([lib/email/resend.ts](lib/email/resend.ts)): on any copy that isn't
  geekdom.com, every email goes to that one inbox, with the real recipients
  in the subject. Set it on Vercel's Preview environment and when testing
  locally (`delivered@resend.dev` is Resend's test inbox) — otherwise a
  reviewer approving a test application emails a real person, or club@.
  Read at send time; ignored on the live domain.
- **`formerMember` ("I was a Geekdom coworking member.") is load-bearing**
  — it reaches the admin detail view and the CSV export.
- **Event requests and Studio partner inquiries are ours too**
  ([lib/inquiries.ts](lib/inquiries.ts)). /club's "Plan an event" and
  /studio's "Contact us" are arrow links (Red is Apply's alone) that open
  [inquiry-form.tsx](components/forms/inquiry-form.tsx) in the slide-out
  — a native `<dialog>` in the top layer, so it escapes the sections'
  reveal transforms, with `data-lenis-prevent`. They post to
  [/api/inquiries](app/api/inquiries/route.ts) — LISTED in
  instrumentation-client.ts's BotID `protect`, like every route that calls
  `isBot()` — which saves the request and emails "we have it" to the
  sender and a notice to `EVENTS_NOTIFY_EMAILS` / `PARTNER_NOTIFY_EMAILS`
  (both fall back to `TEAM_NOTIFY_EMAILS`).
  - **One review step, not the Club's two**: they're requests to talk, not
    memberships. new → accepted ("let's plan it" / "let's talk") or
    declined, each emailing the sender (lib/email/inquiry-templates.ts);
    reopen moves it back to New quietly. Same transaction-checked moves and
    activity logging as applications.
  - **EACH KIND HAS ITS OWN PAGE** (Jesse, December 29, 2026: the three
    shared one "Requests" page, and an event has nothing in common with a
    partner). The sidebar says where they come from: **Reviews** is what the
    APPLY button brings in — Club applications (people) and Team &
    Enterprise (companies); **Requests** is what the Club and Studio pages
    bring in — Event requests and Studio partners. The same four names
    everywhere: Overview, Search, activity log. One list and one page
    underneath ([request-list.tsx](components/admin/request-list.tsx),
    [request-page.tsx](components/admin/request-page.tsx)); addresses in
    `REQUEST_PATHS`. **/portal/admin/requests/[id] stays**, sending you to
    the right page: staff emails and Slack link there. In the activity log,
    old "inquiries" entries are filed by the kind at the end of their label.
  - **An event's list shows what decides it**: When (their own words, so it
    can't be sorted), People, Room. New opens longest wait first.
  - **Requests follow the applications' patterns** (keep them in step):
    contact, notes and history, with the yes or no PINNED in view
    (`DecisionButtons`, shared with applications). **Accepting an event
    STAYS on it**, because holding a room is what follows a yes; everything
    else moves on to the next. Answering saves notes typed but not saved.
  - **The Overview counts accepted events with no room held.** "It doesn't
    need a room" (`roomNotNeeded`) takes one off that list; past holds count.
  - **Typeform is gone from the site** — the popup component, the review
    mockups, their questions and its CSS were deleted. The inquiry forms
    ask the questions that were proposed to Geekdom in those mockups.

## Share cards and metadata

- **Cards are Bone, type-led, and carry no shader.** `pnpm og` photographs
  `/og-preview/[slug]` ([og-card.tsx](components/site/og-card.tsx)) into each
  route's `opengraph-image.png`. The primary wordmark in Geekdom Red is the
  only mark on them — no crown as decoration, flat or WebGL: the guide bans
  marks in gradients or effects and bans the crown as a decorative element,
  and the cards were the shader crown's most distributed placement.
- **Every card is in `OG_CARDS`** ([lib/og.ts](lib/og.ts)), and its two lines
  come from that page's own copy. A PNG with no entry there is an orphan that
  `pnpm og` never regenerates.
- **A page with its own card passes `ownCard: true`** to `pageMetadata()`;
  without it the page gets the root card, with alt text and dimensions.
- **Descriptions stay under 160 characters.** Google cuts at about 155, and
  three pages were losing their last clause — /studio its disqualifier.
- **No price in any description or card.** It lives on /club's membership
  card only.

## Scroll motion

Geekdom asked for "soft scrolling", and when asked whether that meant content
easing in or the page gliding, wanted both. They are two separate mechanisms:

- **Reveals are CSS only.** `Section`'s container carries `reveal-children`,
  so every direct child of every section rises and fades in on its own
  `animation-timeline: view()`. `.reveal` opts in a single element elsewhere.
  Unsupported browsers (Firefox, today), print and reduced motion get the
  content, fully visible, with no animation. Don't rebuild this with
  IntersectionObserver or `motion` — nothing here can get stuck hidden, and
  that property is the point.
- **The glide is Lenis**, mounted once in the `(site)` layout
  ([smooth-scroll.tsx](components/site/smooth-scroll.tsx)). Wheel and
  trackpad only — touch scrolls natively — never for reduced motion, never in
  admin. It still scrolls the real window, so scroll listeners, the navbar,
  `motion`'s `useScroll` and view timelines need nothing from it. A new
  scrollable panel works because of `allowNestedScroll`; if one ever glides
  the page behind it instead, add `data-lenis-prevent` to it.
- **A running transform animation makes its element a stacking context.**
  Every revealed block is one. Tested: the /apply combobox dropdown still
  paints over what follows it. A future `position: fixed` element placed
  INSIDE a section would be positioned against its block, not the viewport —
  portal it out, or give its block `.reveal`-free markup.

## Member portal and admin

**One sign-in, four roles.** `/sign-in` serves members and staff; the
account decides where it lands. Roles resolve on EVERY request in
[lib/auth/session.ts](lib/auth/session.ts), never from the cookie: developer
(`SUPER_ADMIN_EMAILS`), management (the Admin access list), staff
(`@geekdom.com`), member (an email with a `members` doc whose status is
active, trialing or past_due). Admin wins over
member. **Everyone signs in without a password**: members by email link,
staff by email link or Google (the password option came off the form).
**Roles are only given to VERIFIED emails** (`trusted()` in session.ts) —
without that, a password account with an unverified `@geekdom.com` email
would be staff, held back only by Firebase's self sign-up being off. You
can't refuse password tokens instead: Firebase labels email-link tokens
`sign_in_provider: "password"` too, and trying it locked out every member.
A new staff member's FIRST sign-in must be the email link (it creates their
login; self sign-up is off, so Google can't) — the Google error says so. The Google button has no `hd` domain hint any more —
members use personal Gmail, and the hint hid their accounts.

- **/sign-in looks like the portal, not the public site**: the portal's
  top bar (wordmark · "Member portal", "← Back to geekdom.com" top right) and
  one square tile — no CrownPage, no giant red crown (decoration the guide
  bans), no Clay flourish. Members get ONE path, the email link; Google and
  password sit below a rule in a labeled "Geekdom staff" section, because a
  member choosing Google before their account exists got "doesn't have
  access", which read as a rejection.
- **Sign-in links are sent by Geekdom, not Firebase**
  ([app/api/auth/email-link/route.ts](app/api/auth/email-link/route.ts)):
  the Admin SDK's `generateSignInWithEmailLink` + Resend + `signInLinkEmail`.
  Firebase's own email ("sign in to project-geekdom") can't be reworded, so
  the form never calls `sendSignInLinkToEmail`. The route sends only to
  staff and current members — creating their Firebase login if needed, so
  staff need no manual setup once self sign-up is off — and tells anyone
  else "We don't have a current membership under that email" instead of
  "Check your inbox" (Jesse's call: a non-member shouldn't be shown a step
  toward a door that isn't there). That makes the form a membership check,
  so lookups are capped at 10 per IP per 15 minutes. Former members (paused,
  canceled) are told their membership isn't active, with club@ to restart it. One link per address per minute (`authThrottle`). Its continue URL is SITE_URL/sign-in, so that domain
  must be in Firebase's authorized domains.
- **Admin access is managed at `/portal/admin/team`** (Settings → Admin
  access) — the scope of work's "manage administrative user access"
  (November 2026). [admin-access.ts](lib/auth/admin-access.ts):
  `settings/adminAccess` holds `management` (people given the Management
  role), `added` (anyone outside @geekdom.com given staff access) and
  `removed` (an @geekdom.com address switched off without deleting it). **`adminRoleFor()` is the ONE staff check** — the session
  on every request and the sign-in-link route both call it; don't call
  `resolveAdminRole` (the env/domain rule) alone anywhere else, or a
  removed person gets back in. Cached 30s, tag cleared on change.
  - **Three admin roles: Developer · Management · Staff** (Jesse, November
    2026; [roles.ts](lib/auth/roles.ts)). The rule: **Staff do the daily
    work; Management makes the calls that admit people, move money, or
    speak for Geekdom in public; the Developer keeps the keys.**
    - **Developer** — `SUPER_ADMIN_EMAILS` (hosting settings), Jesse. Same
      access as Management; listed, never changeable or removable on the
      screen, so Geekdom can't lock itself out. Replaced "Owner"
      (`superadmin`), which read as Geekdom's own leadership.
    - **Management** — Brooke and Leslie. Given on the screen ("Make
      Management", or Add someone → Role), by Management or the Developer,
      so Geekdom runs its own access without editing hosting settings.
    - **Staff** — every verified @geekdom.com address, plus anyone added.
  - **`can(role, permission)` is the one table.** Management-only:
    `access.manage` (this screen), `tags.define`, `applications.decide`
    (approve, decline AT TEAM REVIEW, ban, reopen — research, "send to the
    team" and the obvious-no decline are Staff's), `members.money`
    (Stripe link/start billing, complimentary tags, a member's status and
    plan, the launch invitations), `data.export` (CSVs), `rooms.configure`
    (the rooms themselves; booking, blocking and cancelling are Staff's),
    `site.claims` (Site copy, Portfolio, Photo archive). Everything else —
    requests, members' records, events, Field Notes (publishing too),
    member resources, the payment-link resend — is every admin's.
  - **The server is the gate**: actions call `adminAllowed(permission)`
    and return `MANAGEMENT_ONLY_MESSAGE`; Management-only pages call
    `requirePermission()` (Staff land on the Overview); the export route
    403s. The sidebar (`adminNavFor`) hides Site copy, Portfolio and
    Photo archive from Staff, and screens hide or disable the controls
    (Staff see a member's status, plan, perk tags and billing read-only;
    an application with the team says Management records the decision).
    Admin access and Tags & perks stay visible to Staff, read-only, so
    they know who to ask. A new admin write picks a permission or
    deliberately none.
  - **Names are set on the screen** — click the NAME (the name is the
    control; a separate "Edit name" button squeezed the column so names
    truncated — Jesse), `setAdminName`: email-link logins carry no name, so a staff member read
    as "brooke@geekdom.com" in the list, history and activity log. Stored as
    `names` in the same doc and preferred by the SESSION (no extra read — it
    rides the cached access list), so it applies on their next page load.
    Blank clears it (an explicit `FieldValue.delete()` — a merge write
    leaves an omitted map key in place; tested). The access writes MERGE
    so they never drop `names`.
    Not a staff profile: no photo or contact details, on purpose — Slack
    and Workspace already have them.
  - Nobody changes or removes their OWN access, and an added person is
    emailed how to sign in, with their role (`adminAccessEmail`). Every
    change is in the activity log ("Admin access"). A future limited role
    (e.g. Reviewer) is a new row in `can()`.
  - @geekdom.com staff appear in the list once they have a login (their
    first sign-in link creates it); people added here appear at once.
  - Tested: plain staff read-only; add → the person reaches the admin;
    remove → sent to sign-in; remove an @geekdom.com address → out, listed
    under "Access removed"; give it back → in again. Roles (November 2026):
    Staff's sidebar lacks the three, the four Management pages send them
    to the Overview, export 403s; Management adds someone as Management,
    makes them Staff, removes them; promoting a Staff user shows them Site
    copy on their next load, demoting hides it.
- **`/portal` is the member portal; `/portal/admin` is the admin behind the
  sidebar's labeled "Admin" switch** (a shield, and "← Member portal" inside
  the admin). It was a bare wrench; an unlabeled tool icon reads as the
  member's own settings. `/admin/*` and `/admin/login` 308 there. The switch
  renders only for staff, but that is UX: every admin page and action calls
  `requireAdmin()`, which sends a signed-in member to `/portal`. Tested: a
  member replaying a staff save action is redirected and nothing is written.
- **The admin sidebar is grouped by the kind of work** (`ADMIN_NAV` in
  lib/portal/nav.ts): Overview on top; **Reviews** — Club applications
  and Team & Enterprise (what Apply brings in); **Requests** — Event
  requests and Studio partners (what the Club and Studio pages bring in;
  the code calls all but applications inquiries, lib/inquiries.ts);
  **Members** — the roster, Rooms and Member resources; **Site content**;
  admin links are named for WHAT STAFF MANAGE, not the public section that
  shows it (Events, not "This month"; Portfolio, not "Built at Geekdom";
  Photo archive, not "Photo wall") — each page's description says where it
  appears; **Settings** — Admin access and the Activity log (the admin itself, not
  the Club — Admin access sat under Members and read as out of place).
  Invitations has no sidebar entry: it's the launch tool for members who
  joined before the workflow, opened from a button on Members and living
  at /portal/admin/members/invitations so Members stays highlighted.
- **THE SIDEBAR IS DAILY WORK; THE REST IS FOLDED, AND TEMPORARY WORK SAYS SO**
  (Jesse, December 28, 2026: "seems really busy… do a better job of
  flagging the things that are temporary"). It was 18 links of equal
  weight. Now Overview, Search, Reviews and Members show; **Site content
  and Settings are one line each** until clicked, and open on their own
  pages (`fold` on the group in nav.ts). A new page goes in a folded group
  unless staff need it most days.
- **LAUNCH TASKS — TEMPORARY** (`/portal/admin/launch`,
  [launch-tasks.ts](lib/admin/launch-tasks.ts)): the jobs that END, in one
  place with progress — invite members, members finish setting up, decide
  the special cases, move billing from Coworks. One link above the sidebar
  with "4 left", and one row in the Overview's Needs attention (it replaced
  Portal launch and the Coworks rows). BOTH VANISH when nothing is left. It counts members
  who were here AT LAUNCH, so a later member can't reopen a finished task.
  Management can close the two people tasks by hand (some members may
  never finish) and reopen them; the billing two end only when they're
  true. The count is cached 5 minutes and cleared by a move, an undo, an
  invitation or a close; it streams, so it never holds a page up. The next
  one-time job is a task here, not a sidebar link. The file's header lists
  what to delete when it's over.
- **After the admin review** (Jesse, November 2026):
  - **Search across the admin** — "Search" under Overview in the
    sidebar, and "/" from anywhere in the admin (not while typing or with
    a slide-out open): [search/page.tsx](app/portal/admin/search/page.tsx)
    matches name, email, company (and city for applications) across
    members, applications and requests, 15 a group — AS YOU TYPE
    ([admin-search.tsx](components/admin/admin-search.tsx): the page
    reads the three lists once, slimmed; the browser filters, and `?q=`
    follows the box with replaceState so it can be linked and reloaded). A member
    result opens their slide-out (`/portal/admin/members?m=<id>`).
    Since December 28 it also finds teams, events, Field Notes, phone
    numbers (by digits) and THE ADMIN'S OWN PAGES by the words staff would
    type ("wifi", "terms"; [admin-pages.ts](lib/portal/admin-pages.ts),
    built from the sidebar and filtered by role). Every word must match,
    in any field: "ruiz acme" works. A new page needs keywords there.
  - **"Why members leave · last 90 days"** on the Overview: left vs
    leaving, the reasons counted (exit survey and staff's), and the
    latest notes "in their words".
  - **The sidebar fits a 900px-tall window** (Search included): tighter
    rows and group gaps — Tags & perks and the activity log sat below
    the fold with no sign it scrolled.
  - **The activity log filters like Members** (December 2026): search, a
    Section dropdown (every area, in the sidebar's order, with "Nothing in
    Rooms yet" for an empty one) and a Person dropdown over one table. It
    was fifteen filter buttons in stacked rows. A list's filters are a
    search box and dropdowns, or `Tabs` for a few stages; never a wall of
    buttons.
  - **Phone Overview**: header buttons wrap instead of squeezing; the
    attention rows' links hide on phones as intended — `cn(LINK_ARROW,
    "hidden …")`, LINK_ARROW FIRST: after it, its `inline-flex` beat
    `hidden` in tailwind-merge.
  - **Every Combobox has a name**: `label` prop, else the field's `name`
    made readable — a `combobox` role takes no name from its text, so
    unlabelled ones read as just "combobox" (axe button-name). axe is
    clean on every admin screen checked.
  - Checked, not a bug: imported applications' dates come from Airtable's
    "Record Created" (noon Central) — a "today" date is a real, recent
    Airtable application.
- **Settings → Emails** (Jesse, November 2026; editable and two-way
  December 2026). **ONE START PAGE, TWO PLAIN LISTS, ONE BUTTON** (Jesse:
  a two-pane browser — 45 emails beside a preview, under two tabs — left a
  first visitor not knowing where to start): "Write to members" in the
  header; **To members** (drafts, then sent) and **Sent automatically**,
  FOLDED BY MOMENT — nine closed groups (native `<details>`), each heading
  saying how many emails it holds and how many have edited wording, so a
  change is never hidden (Jesse: 45 rows read as "a really long list").
  Folded by group, not per email: each email is one line already. Each
  automatic email opens on its own page (`/emails/automatic/[key]`), and
  every page inside has "← All emails". Don't bring back the two-pane
  browser or the tabs.
  - **Sent automatically** — every email the site sends on its own, exactly
    as received: who gets it, when, subject and preview line,
    desktop/phone, "Send a test to me" (the admin's own address,
    "[Test]"). [catalog.ts](lib/email/catalog.ts) builds each from
    the REAL template with sample data; a new automated email needs an
    entry there, and its key must match its template's key.
    **Management edits the wording** ("Edit wording", `emails.manage`): each
    template is built with `editable()` in
    [member-templates.ts](lib/email/member-templates.ts) — its WORDS are
    named fields with the shipped wording (subject, preview line, heading,
    paragraphs, button, small print), `{merge fields}` fill in the person
    (`{first name}`, `{amount}`, `{calendar link}`…), and the FACTS stay in
    code (amounts, links, receipt tables, who it goes to). A blank field
    drops out except the required ones; an unknown `{merge field}` is
    refused on save. Edits are stored per field, only where they differ, in
    `settings/emails` ([edits.ts](lib/email/edits.ts), cached 60s, tag
    `email-copy`), and **applied inside `sendSafely`** — so call sites pass
    the whole email (`sendSafely({ to, mail })`) and never know edits
    exist. Variants are separate emails (approved with link / link to
    follow / Enterprise; terms changed / first time; comp ending with
    billing / add a card; one booking today / several; event vs Studio
    requests). Plain text is DERIVED from the HTML (`htmlToText`), so an
    edit can't leave it saying something else. Converting kept 36 of 39
    emails word for word; the other three were fixes ("sent a event" →
    "an event"; a stale "hours are back in your week").
  - **To members** (`/portal/admin/emails/members/new`, `/members/[id]`) — emails staff WRITE:
    the look (**Geekdom** — the shell with wordmark and footer — or a
    **Plain letter**), subject, preview line, the message in the admin's
    RichEditor (`{first name}` greets each person;
    [letter.ts](lib/email/letter.ts) renders the allowlist to email HTML,
    and the composer previews with the same function), an optional button
    (https/mailto only), **who gets it** ([audience.ts](lib/email/audience.ts):
    everyone current, a plan, a tag, never signed in, signed in but
    hasn't finished setting up (the welcome flow — how staff nudge anyone
    who stalls, instead of an automatic reminder), or people picked —
    then untick anyone; former members never), and where replies go
    (club@ by default, or the sender). Every admin drafts and tests;
    **only Management sends** ("Review and send" → "Send to N members").
    The server resolves the recipients again at send time, moves the draft
    to "sending" in a transaction (no double send), and sends each person
    their OWN copy in Resend batches of 100.
  - **Unsubscribe**: every member email carries a signed link
    (`/unsubscribe` — asks first, because mail scanners open links) and a
    one-click `List-Unsubscribe` header (`/api/email/unsubscribe`, RFC
    8058). It sets `MemberDoc.emailPrefs.announcements = false`; Profile
    has the switch to turn it back on. Unsubscribed members are skipped and
    counted. Billing, sign-in, Terms and booking emails always go. The
    signing key derives from RESEND_API_KEY (nothing new to set).
  - **Every send is recorded** ([log.ts](lib/email/log.ts), `emailLog`, one
    doc per address — never the body) and shows in the member slide-out's
    **History** ("Emailed: …" · Delivered / Bounced / on a test copy). A
    sent member email shows each person's delivery.
    [app/api/resend/webhook](app/api/resend/webhook/route.ts) takes
    Resend's events (signed, `RESEND_WEBHOOK_SECRET`; unset → 503, and the
    log just stays at "sent"); statuses only move forward.
  - Tested on the PREVIEW database with email redirected: edit → preview →
    save → test send; a bad merge field refused; a member email to 3 (1
    unsubscribed skipped); unsubscribe page, forged link, one-click; the
    History line; the webhook (forged 400, delivered, late "delayed"
    ignored).
- **The email logo is on Vercel Blob** (`EMAIL_LOGO` in
  member-templates.ts), not the site: the review and staging URLs are
  behind Vercel's login, and geekdom.com answers an automated image fetch
  with Vercel's bot challenge — both 403, so logos arrived broken. Blob
  serves it to anyone (checked as Gmail's image proxy).
- **The admin follows the brand, but works like a tool** (Linear / Vercel
  dashboard conventions; Jesse's call, November 2026). ADMIN ONLY — the
  public site and the member portal keep the brand's reading conventions.
  - **Kept from the brand**: palette, Rubik, square corners, Graphite buttons
    only (no red "Sync photos" / "Approve"), arrow links for secondary
    actions, dashed notices (no off-palette tints), content capped at
    max-w-7xl, the same account menu at the foot of the sidebar.
  - **Lists are tables** ([admin-ui.tsx](components/admin/admin-ui.tsx):
    `Table`, `Th`, `Tr`, `Td`, `RowLink`/`RowButton`): 44px rows, a sticky
    header row, fixed layout (each `Th` sets its width, long text
    truncates), the whole row clickable. Sort where it helps — in the URL on
    server pages (Applications: `?sort=&dir=`), in state on client lists
    (Members). Hide the least useful columns below md/lg rather than letting
    a phone scroll sideways.
  - **Don't show a column that says the same thing on every row**: the
    Status column appears only on an "All" tab; Company only when someone
    in view gave one.
  - **Status is a square marker + a word** (`Status`, `ApplicationStatusLabel`,
    `MemberStatusLabel`, `InquiryStatusLabel`), never a tinted chip, and
    never wraps. Only a real problem is red (past due); waiting in a queue
    is Clay ("todo"), not an alert. `MemberBadge` stays for the member
    portal.
  - **Labels are sentence-case Rubik 13px** (`ADMIN_LABEL`), not tracked
    uppercase mono; Tile takes `plainLabel` in the admin. `FieldGroup` keeps
    its mono legend because the member portal's drawers share it.
  - **No eyebrow on PageHeader** — the sidebar already names the group.
    Compact 24px title, on purpose. Views are underlined `Tabs` (with
    counts).
  - **A review is a PAGE, not a drawer** (an application, a request —
    [review-layout.tsx](components/admin/review-layout.tsx)): drawers are
    for editing a record; reviewing is reading long answers beside a
    decision that emails someone. Answers left, grouped by what decides
    it (Who they are / Why Geekdom / Anything else) as ROWS — a SHORT
    LABEL left ("In one sentence", "Building", "Shipped, last 90 days"),
    the answer right, Geekdom's full question on hover (Jesse: the
    full-question labels read unstructured). Freehand links are
    CLICKABLE wherever they're typed ([lib/linkify.ts](lib/linkify.ts):
    two in three imported answers have no "https://"), and the site and
    "Links to work" answers are one "Links" row;
    the next step (an application's write-up beside it; a request's staff
    notes), details and history in a right column that scrolls on its own. Ban is a quiet link at its foot.
  - **Previous / Next walk the list the reviewer came from** — the row
    link carries the tab and sort, and both sides order through
    [review-queue.ts](lib/admin/review-queue.ts), so they can't disagree.
    j / k do the same outside a text field. A decision moves on to the
    next item (else the one before, else the list) and says what it did
    there (`?done=`, cleared from the address once shown).
  - **THE OVERVIEW ANSWERS TWO QUESTIONS** (Jesse, December 28, 2026: "too
    busy"): what needs me today, how is the Club doing. THREE sections:
    Needs attention (Launch tasks is its first row while it lasts), one row
    of numbers, Rooms today. "Why members leave" shows only once someone
    has. Off the page, each on its own: next on the homepage, recent
    activity, recently joined, the Launch tasks panel. The entries below
    are the history; this one wins. Don't add a section that answers
    neither question.
  - **The Overview is ONE SCREEN, MOSTLY** (Jesse, December 2026: "too
    busy and really long" — 2,324px became 1,236px at 1440 wide): one
    inbox (Needs attention, with the Coworks rows in it), one row of
    numbers (members, applications; Club revenue and collected for
    Management — "Signed in" and "Past due" left, covered by Portal launch
    and a Needs attention row), Portal launch, then four short lists of
    FOUR one-line rows, each with its "All" link. Field Notes left the page
    (unpublished changes are an attention row); "Why members leave" shows
    only once someone has. **globals.css's heading/paragraph wrapping
    (`text-wrap: balance` / `pretty`) lives in `@layer base`**: unlayered it
    beat every utility, so `truncate` and `whitespace-nowrap` on a <p> or
    h1–h3 silently wrapped — 12 places, admin portal tables and lists and
    two member-portal spots. Keep site-wide element rules in a layer.
  - **The Overview, December 2026 additions** (Jesse): **"You have N
    applications picked up"** heads Needs attention (→ Applications
    `?mine=1`, which filters to your research); **The move from Coworks**
    — Club members still on a Coworks plan (→ Members, view "On a Coworks
    plan") and people paying Coworks who aren't in the Club, counting down
    to `COWORKS_DEADLINE` ([lib/transition.ts](lib/transition.ts) — Feb 28,
    2027 until Geekdom names the day); dollars for Management only, and
    the money row adds "Still billed through Coworks: $X/month". From the
    same cached Stripe read (`coworksCents`, `coworksCustomerIds` in
    money.ts), shared per request with React `cache()`; nothing on the
    sandbox. **Portal launch** — invited / signed in / agreed to the terms
    / finished the welcome / billing in hand, each "n of current".
    **Rooms today** — the day's bookings, who, "in use". The money read
    was ~300 Stripe calls on the live account (a retrieve per Coworks
    invoice); it now names products in one list and judges ended
    subscriptions from the invoice itself (~11s cold, cached 5 min).
  - **The Overview leads with "Needs attention"** — Linear's inbox: one
    row per kind of waiting work, each a count with a link to do it, and a
    row with nothing in it isn't shown (overdue applicants, initial and
    team review with the oldest's age, approved-but-unpaid, new requests,
    past due, nothing upcoming on the homepage, Field Notes with
    unpublished changes). "Waiting longer than two weeks" holds Geekdom to
    /apply's own promise. Then three numbers that move — current members
    (+ joined in 30 days), applications through /apply in 30 days vs the
    30 before, and portal sign-ins (the launch question) — then events,
    activity, recently joined and Field Notes. The add actions are in the
    header (`?add=1` opens the right drawer).
- **The top bar's right side**: "Admin portal" (staff only — it pairs with
  the "Member portal" label; not "Admin", not "management platform"), then
  the ACCOUNT MENU ([account-menu.tsx](components/portal/account-menu.tsx)):
  initials + name opens Profile, Admin portal (staff), geekdom.com (a new
  tab — the portal's only way back to the public site) and "Sign out" in
  words. It replaced a bare sign-out icon parked away from the name.
- **Two layouts in one shell** ([portal-shell.tsx](components/portal/portal-shell.tsx)):
  the MEMBER portal is a top bar (five pages — Book a room joined in
  Phase 4 — full width, the directory needs it) with a bottom tab bar on phones; the ADMIN keeps the sidebar.
- **The dashboard is a bento** ([app/portal/page.tsx](app/portal/page.tsx)),
  ordered by what changes most: the membership as ONE LINE under the
  welcome (plan · since · "Profile and billing →"; past due gets its own
  notice — it was a two-column tile for three facts that live on Profile);
  This month in the Club beside **Book a room** (your next bookings and
  hours left this week, or the way in); New in the Club full width (four
  newest — the people tile, and the reason the dashboard exists:
  everything else is Geekdom broadcasting, and the Club's promise is a
  person); the REAL latest Field Note (featured, else newest — it was a
  hard-coded sample with a dead link) beside Slack over Follow; Since 2011;
  a slim "Need something?" row. No "Sample content" banner — nothing on
  it is a sample. No Studio tile — that's the Club→Studio pathway Geekdom
  ruled out.
- **The profile leads with the DIRECTORY PROFILE** (the wide column — it's
  how other members see you, and the part a member works on), with a
  "Complete your profile" line naming what's missing (headline, role, ask
  me about, bio — each opens the editor). Beside it ONE membership panel:
  a Graphite band (plan, status, member since), then billing — plan,
  next payment, card, Manage billing, payment history. It was a Graphite
  card AND a billing section that each carried a date and disagreed
  ("Renews —" beside "Next payment"). The ten-field form opens in the
  slide-out from the card's Edit — never inline. Sample billing is said
  INSIDE the billing panel, not as a page banner; staff keep the preview
  notice. On a phone the profile comes first.
- **Tags & perks** (Settings → Tags & perks, `/portal/admin/tags`; Geekdom,
  November 2026 — TAGS, not discount codes: a code is something a member
  must know and type; a tag is staff deciding "this person gets this").
  [lib/perks.ts](lib/perks.ts) (rules), [perks-server.ts](lib/perks-server.ts),
  [perks-actions.ts](lib/perks-actions.ts).
  - **Definitions** in `settings/memberTags`: name (the lowercased key members
    carry), label ("DEVSA community"), effect — label only / complimentary
    for N months / complimentary, no end date — and a staff note.
    **MANAGEMENT creates and changes them** (`tags.define`); every admin can
    read the list and apply LABEL tags; perk tags are Management's
    (`members.money`).
  - **Tags are CREATED ONLY in Tags & perks** (Jesse, November 2026): a
    tag exists to turn on a discount or a complimentary membership, so a
    member's slide-out PICKS from the defined list (`TagPicker`, a
    Combobox — no typing), and `saveMember` refuses a new tag that isn't
    defined. A tag a member already carries from before the rule stays
    until removed; Tags & perks lists any such as "Not set up", with a
    count, and Management clicks one to define it under the same key.
    Under the picker, Management gets "New tag in Tags & perks ↗" — a NEW
    TAB (`/portal/admin/tags?new=1` opens the form), not an option inside
    the list: leaving the page would lose the half-filled member. Coming
    back to the tab refreshes, so the new tag is in the list and the form
    is as they left it (tested). Logged ("Tags & perks").
  - **Applying a perk tag** in a member's slide-out (the Tags field; a
    preview says what saving will do) stamps `MemberDoc.comp` — tag, label,
    since, until (**12 months from the day applied** for DEVSA), by,
    paused — and, if they have a Stripe subscription, **pauses its billing
    until then** (`pause_collection`, behavior "void", `resumes_at` =
    until; Stripe resumes it on its own). **Removing** the tag ends the
    period today and resumes billing. Re-adding a tag can't restart a
    period, and editing a tag's terms never changes anyone already tagged.
  - Shown to the member (it's the one tag they see): dashboard line
    "· complimentary until …", profile billing "Complimentary until …,
    courtesy of DEVSA community" (no sample billing when there's no Stripe
    billing). Staff: the slide-out's "Complimentary" row, "· complimentary"
    beside the plan in the Members list, perk tags shown by their label.
  - Tested end to end (sandbox): create → apply (paused until next year) →
    member view → remove (resumed).
  - **The reminder**: a daily Vercel cron (vercel.json, 9 AM Central) hits
    [/api/cron/comp-reminders](app/api/cron/comp-reminders/route.ts) with
    `Authorization: Bearer $CRON_SECRET` (unset → it refuses: fails
    closed). Members whose period ends within 30 days get
    `compEndingEmail` ONCE (`comp.remindedAt`): the start date, amount and
    card; or "add a card" (none, or it will have expired by then); or "the
    Club team will be in touch" (Enterprise, or a Coworks plan running).
    Already canceled → nothing. Stripe unreadable → no email that day, never
    "add a card".
  - **BILLING STARTS BY ITSELF WHEN THE FREE PERIOD ENDS** (December 28,
    2026; [after-comp.ts](lib/stripe/after-comp.ts)): saving a card, or
    confirming the one on file at the end of the welcome flow, creates
    their Solo/Team subscription with `trial_end` = the period's end;
    $0 before it. The daily job catches what those missed (Stripe refuses a
    start over two years out). Never for no end date, teammates, Enterprise,
    anyone on a Club or Coworks plan, or one canceled during the period.
    TAG REMOVED EARLY: billing moves to 7 days out (never the same day) and
    `compEndedEarlyEmail` gives the new date. Swapping one perk tag for
    another in a save starts the new period. The approval email says what it
    costs afterwards; onboarding gives the date and no price. Tested with
    Stripe's test clock: $0 the day before, $100 after. The
    Overview shows "N complimentary memberships end in the next 30 days"
    → Members filtered to **Complimentary** (`?view=comp`).

  (Geekdom decision). LIVE since November 2026 against a Stripe SANDBOX
  ("Geekdom website" — a clean one, not the old account's test mode, which
  still holds coworking-era plans):
  - **The drawer** ([billing-live.tsx](components/portal/billing-live.tsx))
    reads Stripe on every visit ([lib/stripe/billing.ts](lib/stripe/billing.ts)
    `getBilling`, uncached — it's one member's money): plan, next payment,
    card, invoices (Stripe's PDF + hosted receipt), and a past-due banner.
    Actions ([billing-actions.ts](lib/stripe/billing-actions.ts)) resolve
    the PAYER from the session — never an id from the browser, never a
    teammate: **update card** (Stripe's Payment Element in the drawer
    confirming a SetupIntent — card numbers go browser → Stripe; it pays
    anything owed with the new card), **pay now**, **cancel at period end /
    keep it**. The design mock (billing-drawer.tsx) stays for staff
    previews and copies without Stripe; the profile panel shows "Sample
    billing" only then.
  - **The invoice list reads like Vercel's, in the brand**: an **Upcoming**
    row first (Stripe's `invoices.createPreview` — date, amount, period; a
    complimentary member's reads "Complimentary until …", from
    `pause_collection.resumes_at`), then each invoice named by the MONTH it
    bills for, marked **Paid** (Graphite) / **Due** (Red, with Pay now on
    that row) / **Void** (hollow) — a square marker and a word, never a
    tinted pill. Stripe sets the status; nobody labels an invoice by hand.
    **Not an endless list**: Upcoming, anything Due, and the latest three
    (`RECENT`); the rest of the newest 24 (two years) fold behind "Show N
    earlier invoices", and anything older is a line pointing to club@.
    Every member is on autopay (the subscription charges the card); there's
    no pay-by-invoice or ACH.
  - **The portal only ever pays THE CLUB'S invoices** (December 2026;
    `isClubInvoice` in lib/stripe/link.ts, shared with the webhook).
    Geekdom's Stripe account bills Coworks' plans on the SAME customers, so
    "update card" (which pays what's owed with the new card) and "Pay now"
    skip a Coworks invoice, and the billing view never offers "Pay now" on
    one — Coworks collects its own. Tested on the sandbox: a $100 Club and a
    $75 Coworks invoice open on one customer; only the Club one is payable.
    (Updating the card still sets the CUSTOMER's default, which Coworks'
    plans also charge — 201 of 278 live subscriptions have no card of their
    own. One card everywhere is usually what the member wants.)
  - **Card only, no Stripe Link** in the Payment Element (`wallets.link:
    "never"`): Link's banner, "save my information" box and "Bank · $5
    back" tab were off-brand and sign members up for a Stripe account.
  - **The webhook** ([route.ts](app/api/stripe/webhook/route.ts)) RE-READS
    every subscription and invoice from Stripe rather than trusting the
    event's copy — the sandbox's default API version is 2017, whose
    subscriptions carry no item-level period end. It sends Geekdom's own
    billing emails (member-templates.ts): receipt on `invoice.paid` (and
    `lastPaymentAt`/`lastPaymentCents` on the member), "update your card"
    on `invoice.payment_failed`, cancellation confirmed / welcome back when
    `cancel_at_period_end` flips, membership ended on deletion. Each event
    is handled ONCE: CLAIMED before any work (`stripeEvents/{id}` created
    with `create()`, [webhook-claim.ts](lib/stripe/webhook-claim.ts)), so
    a delivery arriving while another runs gets a 409 and Stripe retries
    later; a failed handler RELEASES the claim so the retry runs it. A
    subscription event before its member exists is retried only if it's
    OURS (`metadata.plan`) and not canceled — other apps' subscriptions on
    the account are skipped, not retried for days.
    **It acts ONLY on the Club's billing** (December 2026): a Club
    subscription (`isClubSubscriptionLive` — ours, or Coworks' own "Club
    Membership"), the member's recorded `stripeSubscriptionId`, our mailbox
    and one-off invoices, and checkouts carrying `metadata.plan`. Geekdom's
    live account also bills Coworks' plans, and once members are LINKED to
    their customers, a Coworks charge sent a "Club membership" receipt, and
    ending a Coworks plan during the move ended the member's access with a
    goodbye email. Tested on the sandbox (7 cases). Testing tip: the
    sandbox's real events also reach STAGING (older code, live database) —
    create a QA member only after its fixtures' events have landed.
  - **A CLUB PLAN COWORKS STILL RUNS IS MIRRORED, NEVER ACTED ON**
    (December 2026; `isCoworksClubSubscription` in lib/stripe/link.ts).
    Geekdom launches the portals but KEEPS BILLING IN COWORKS until staff
    move each member (mid-January, at their choosing). So for a "Club
    Membership" subscription the site didn't make and nobody has moved:
    the WEBHOOK keeps the record in step (status, next charge, last
    payment) and sends NO email — Coworks sends its own; one that ENDS
    keeps the member's status and sets `billingEnded` for staff to decide,
    never cutting access; the MEMBER'S billing panel shows everything and
    lets them update the card, but has no "Pay now" (`isPayableHere`),
    "Cancel" or "Keep" — it points to club@ (refused on the server too);
    the welcome flow's membership step says Coworks bills
    them for now. "Move to Club billing" ends all of it for that member:
    the site's own subscription, emails and controls take over.
    **MANAGEMENT CAN STILL CANCEL (or keep) A COWORKS-RUN PLAN** from the
    slide-out — it's a subscription in Geekdom's own Stripe account. That
    is a decision, not a lapse, so the member IS emailed, access ends on
    the date chosen, and they can undo it in the portal. The webhook tells
    the two apart by a mark on the subscription itself
    (`geekdom_canceled_here` / `geekdom_kept_here`; `isCanceledHere`),
    which goes stale if Coworks reverses it. (Blocking the button was tried
    and undone the same day — Jesse.) Coworks' own screens may still list
    them; the form says so. Tested on
    the sandbox beside a site-made control: the same four events sent 0
    emails and kept access, against 4 emails and canceled.
  - **REFRESH FROM STRIPE** ([lib/stripe/refresh.ts](lib/stripe/refresh.ts);
    Jesse, December 2026). A linked member's record keeps a COPY of their
    Club billing (subscription, status, next charge, cancel flag); on a
    view-only copy the webhook stands down, so the copy stood still while
    Coworks billed (Dec 1: 15 renewals, 3 trials became paid, Julie
    Navarro's Club plan canceled). The refresh re-reads Stripe (read only)
    and rewrites the copy; when the subscription on the record ENDED it
    sets `billingEnded` and KEEPS THE STATUS — a lapsed Coworks plan isn't
    proof they left, and canceling cuts access — so a person decides
    (Overview row, Members view "Club billing ended", a row in the Billing
    box; changing their status clears it). No emails, nothing written to
    Stripe; logged as "Stripe refresh". **It runs itself on a view-only
    copy**: the Overview and Members call `after(refreshIfStale)` and run
    one in the background when the last is over 20 hours old (lock:
    `settings/stripeRefresh`; `maxDuration = 120` on both pages) — Vercel's
    scheduled jobs don't run on preview deployments, so a cron couldn't.
    First applied Dec 3: 15 updated, 1 billing ended. After launch the
    webhook does this, and the refresh stands down (view-only off).
  - **VIEW-ONLY BILLING, `STRIPE_VIEW_ONLY=1`** (Jesse, December 2026 —
    staff hesitated because the 57 members showed "No billing on file"):
    a copy pointed at Geekdom's LIVE account with a READ-ONLY restricted
    key shows real cards, plans, invoices and the money row while Coworks
    still bills. Every Stripe write refuses with `VIEW_ONLY_MESSAGE`
    (server.ts) — member billing actions, the admin's Stripe actions, perk
    pauses, checkout links (`canCheckout` is false) — and the screens hide
    those controls; LINKING still works (it writes only our record). The
    webhook acknowledges and ignores everything. A customer linked on one
    account and read with the other's keys shows "no billing" (admin:
    "Linked to cus_… on Geekdom's live Stripe account"), never an error.
    Invoices for a non-Club plan carry `otherPlan` ("Community Membership
    (Coworks)") so a Coworks bill never reads as the Club. At launch: drop
    the flag, use the site's own live key.
  - **Prices**: `STRIPE_PRICE_SOLO` / `STRIPE_PRICE_TEAM` (lookup keys
    `club_solo_monthly`, `club_team_monthly`, metadata `app: next-geekdom`);
    `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` for the card form. Local webhook:
    `stripe listen --forward-to localhost:3000/api/stripe/webhook` (its
    `--print-secret` is `STRIPE_WEBHOOK_SECRET`).
  - **Testing**: Stripe's hosted Checkout blocks automated browsers — test
    the checkout step by hand (card 4242 4242 4242 4242); everything after
    it (webhook, drawer, card update, cancel/keep) was tested end to end
    with an API-made subscription on the test card.
  - **`/account` sends members to sign in** and opens Profile → Billing
    (old emails and bookmarks still point there). The emailed Stripe
    billing-portal link, its route (/api/billing/portal), form and email,
    and the unused "open Stripe's portal" action were REMOVED — members
    never see Stripe's hosted pages.
- **Every member-portal page starts with `PortalPage`**
  ([portal-page.tsx](components/portal/portal-page.tsx)): eyebrow, Section-H1,
  optional sample notice, then Tiles. No full-width rules, no standfirst —
  the older header sat 12px lower and ruled past the column, so titles
  jumped between tabs. FAQ & resources is two columns: the FAQ tile (with
  live resources above it, "coming soon" folded to one line) beside a
  sticky "At a glance" + "Still have a question?" column.
- **The directory is master/detail, not a card grid** — next-angels'
  pattern, because it has to hold 400+ people: an alphabetical list under
  sticky letter headings (`top-16`, under the 64px top bar) with an A–Z
  jump bar, a sticky profile pane on desktop, the slide-out on phones.
  Search covers "Ask me about" so "who knows X?" is answered by typing X.
  Each row's second line is role · company, else the HEADLINE — most
  imported profiles have neither role nor company, and a list of bare
  names said nothing about who to talk to. The pane shows only sections
  the member filled in (an empty "Ask me about" heading read as broken),
  with one quiet line for a sparse profile. The audience filter appears only once a member
  has set one, and lists only audiences in use (none imported had one).
- **"Ask me about" is the directory's spine, so it's REQUIRED in the
  welcome flow** (≥1 topic; Jesse, November 2026 — all 57 imported
  profiles had none). One field, [topic-input.tsx](components/portal/topic-input.tsx),
  in the welcome flow and Profile → Edit, offering the topics members
  already use ("Members use: + fundraising") so spellings converge
  (`topicsInUse` in lib/directory.ts, case-insensitive, shown in the most
  common spelling). In the directory a profile's topics are buttons that
  show everyone with that topic, and an "Ask about:" row lists topics
  two or more members share.
- **The welcome flow STARTS FROM THEIR APPLICATION** (Jesse, November
  2026; [application-prefill.ts](lib/application-prefill.ts)) — the
  import's mapping: "In one sentence" → Headline (160, cut at a word),
  "What are you building?" → About, "LinkedIn or personal site" →
  LinkedIn or Website, Company → Company. EMPTY FIELDS ONLY (what they
  wrote wins), nothing saved until "Save and continue", and the step
  says "We started this from your application." The application is
  found by `applicationId`, else their newest approved one by email, and
  never changes — it's staff's record; the profile is the member's.
  Step 1 still fits 1440×780 with the note (the "You'll be listed" line
  sits beside the Save button to make room).
- **The welcome flow, improved** (Jesse, November 2026):
  - **Starter topics** ([lib/topics.ts](lib/topics.ts), `STARTER_TOPICS`):
    suggestions are the topics members use, most common first, then the
    starters nobody's used yet — on launch day nobody has any, and the
    spellings would drift. Geekdom may edit the list.
  - **The headline is a two-line box** ([headline-field.tsx](components/portal/headline-field.tsx))
    with a count in its corner — one paragraph (Enter adds no break), 160
    max, here and in Profile → Edit (which capped it at 120).
  - **The directory row previews live** beside step 1's photo and headline
    (photo, name, headline) — what "How members will see you" means.
  - **The membership step says what happens with money**: "Nothing is
    charged today. Your $100/month membership starts when the Club team
    confirms the date — you'll get an email first"; a card already on
    file can be swapped ("Use a different card" → Stripe's form, the
    Manage billing flow); "You're all set" says it renews monthly on the
    card and where receipts are.
  - **"You're in" shows People to meet** (lib/portal/people-actions.ts,
    read when the step opens so it uses the topics just saved): up to
    three listed members sharing their topics ("You both know
    fundraising"), else the newest members. "Ask for an intro" finishes
    the welcome and opens `/portal/directory?m=…&intro=1` — their profile
    with the intro form open.
- **After the portal review** (Jesse, November 2026):
  - **The dashboard checklist doesn't repeat the welcome flow**: once
    `welcomedAt` is set, `stepsFor` drops profile, directory and basics
    (the welcome covered them) — events, and Slack once its link is set,
    under "One more thing." / "Two more things." Its directory line no
    longer says "You're listed" (a member may have hidden).
  - **Profile**: the directory switch is ON the card (saves when
    flipped); billing shows the LAST payment, and the full invoice list is
    Manage billing's (a second "Payment history" list disagreed with it);
    an **Intros** card lists who you asked and who asked you
    ([intros.ts](lib/portal/intros.ts) — never the note); "Role" no longer
    prints as a placeholder.
  - **Rooms**: each booking has "Add to calendar" — an .ics (Apple /
    Outlook) and a Google link ([calendar.ts](lib/rooms/calendar.ts)); the
    confirmation email carries the Google link (and lost a stale "hours
    back to your week" line); a **morning-of reminder**
    ([room-reminders](app/api/cron/room-reminders/route.ts), vercel.json,
    13:00 UTC = 7 AM CST / 8 AM CDT) emails each member today's bookings
    once (`remindedAt`), CRON_SECRET-gated like comp-reminders.
    `toBooking` tolerates a booking with no `createdAt`.
  - **Phone dashboard**: "Need something?" follows the people tile
    (`max-lg:order-*`); Field Notes, Slack/Follow and Since 2011 after it.
  - **Accessibility**: axe-core (WCAG 2.1 A/AA) is clean on every member
    page and panel. Fixed: a hidden profile was shown at 50% opacity
    (failed contrast — it now says so in words, dashed border in the
    welcome preview); the photo field's file input had no label.
- **"Ask {name} for an intro"** on every profile but your own
  ([intro-actions.ts](lib/portal/intro-actions.ts)): Geekdom emails the
  member your note (`introRequestEmail`) with REPLY-TO set to you — their
  reply comes straight to you, and their address stays private until
  they answer. A 20–1,000 character note; 5 a day per member and the same
  person once a week (`introLimits`, in one transaction); `intros` keeps
  who, whom and when — never the note. Staff without a membership see a
  line instead of the button. Tested with Resend's test inbox: delivered,
  reply-to correct, the repeat refused.
- **The directory is REAL MEMBERS, LISTED BY DEFAULT** (Geekdom's call,
  November 2026) — [lib/directory.ts](lib/directory.ts): every current
  member whose `profile.listed` isn't false; they opt out at Profile →
  Edit. PROFILE FIELDS ONLY (headline, role, company, "ask me about", bio,
  links) — never an email or a phone. The profile is stored on the member
  (`MemberDoc.profile`, saved by `saveMyProfile`, the member resolved from
  the session); the dashboard's "New in the Club" is the four newest
  listed. The sixty invented sample people were deleted. Photos aren't
  stored yet — initials stand in (`public/mock/avatars/` remains only for
  the sample Field Notes authors, illustrated, never photos).
- **Outside `(site)`** — no public navbar, footer or Lenis. Same brand: Bone,
  Rubik and Plex Mono, square corners (the admin's old `rounded-*` was swept
  out), Graphite `ink` for main actions because Geekdom Red is reserved.
- **No `window.confirm` anywhere** — use
  [confirm-dialog.tsx](components/ui/confirm-dialog.tsx): a centered native
  `<dialog>`, square on Bone, the thing as a small receipt, one plain line
  on what happens, the action in Graphite and the safe choice ("Keep it")
  holding the cursor; errors stay in it, success closes it. Cancelling a
  booking and taking someone off a team use it. Mid-function,
  `useConfirm()` in the same file is the one-line swap.
- **Custom dropdowns only, never a native `<select>` or date picker** —
  Jesse's call. Use [combobox.tsx](components/ui/combobox.tsx) (now with a
  controlled `value` and a `searchable` override) and
  [switch.tsx](components/ui/switch.tsx). Event dates are month/day/year and
  15-minute time comboboxes, in Central time.
- **Admin editing happens in a right-hand slide-out**
  ([drawer.tsx](components/ui/drawer.tsx)), next-sasw's pattern rebuilt
  without `motion`: a native `<dialog>` (top layer, focus containment,
  Escape) with the slide in CSS (`.drawer` in globals.css). One column of
  `FieldGroup`s, the actions pinned in its footer ON THE RIGHT, Cancel then the
  main button last (notes, Delete and previous/next go left, `mr-auto`). CLOSING NEVER LOSES
  WORK: the X, Escape and a click outside ask first when something changed —
  give a new form's Drawer its `draft` (or `unsaved`). Cancel closes at once. Not inline forms above the
  list — Jesse found that "staggered". Mark the first field `data-autofocus`;
  React's `autoFocus` loses to `showModal()`.
- **TEAMS ARE RECORDS** (Geekdom, November 2026: "teams is a string" — it
  was the owner's free-text Company). [lib/teams.ts](lib/teams.ts): a
  `teams` doc holds the name, plan (Team / Enterprise), seats and the
  OWNER (who pays); the owner and every teammate carry `teamId`. The
  owner model below is unchanged underneath — billing and status still
  live on the owner — so the webhook and `syncTeamStatus` need nothing new.
  - **Members → Teams** (`/portal/admin/members/teams`, a TAB on Members,
    not a sidebar row — the sidebar fits 900px): the accounts, who pays,
    seats used, monthly; "Create a team" around a current member who pays
    (Management). The slide-out's people are the owner's TeamCard.
  - **PLAN FIRST, THEN THE TEAM** (Jesse, December 2026 — a Solo member was
    offered a Team dropdown): the Team row appears only on a Team or
    Enterprise plan, listing that plan's teams or "Their own … account —
    they pay". On their own account the text field reads **Team name** /
    **Account name** (Solo: Company) — it names the new team record, then
    the record is the source. A teammate leaves by going back to Solo; a
    plan change with no team picked is refused, not read as leaving.
    Joining a team is Management's, like the plan. Picking a team and a
    Team plan in one save joins it — it no longer makes them an owner first.
  - **The member slide-out's Team is a DROPDOWN** of team records, never a
    typed company: picking one makes them a teammate (`joinTeam` — plan,
    company and status follow; refused if they pay for their own Club
    subscription, pay for a team, or the seats are full); "No team" takes
    a teammate off (their membership ends, as before). An owner's Team row
    is read-only, and their Plan locks — it changes on the team.
  - **A team record appears wherever an owner does** (`ensureTeamFor`):
    a Team checkout (webhook), an approved Enterprise application, and
    Management moving a member to Team/Enterprise. A team's name is its
    people's `company`. Transactions READ BEFORE THEY WRITE — Firestore
    refuses a read after a write (createTeam shipped that bug for an hour).
- **Teams: a Team membership is up to 10 people, the owner included;
  Enterprise has no fixed cap** (`seats` in `PLANS`; Enterprise's cap is
  ours, pending Geekdom). [lib/team.ts](lib/team.ts). EACH PERSON IS STILL
  A MEMBER IN THEIR OWN RIGHT — their own `members` record, login and
  directory profile — so sign-in and the directory need no special case. A
  teammate's record carries `teamOwnerId` (the member who applied and
  pays); the OWNER'S STATUS IS THE TEAM'S: `syncTeamStatus` copies it to
  every teammate from the Stripe webhook and from staff saving the owner,
  so a paused, canceled or past-due owner takes the team with them and a
  reactivated one brings them back (tested). The owner adds and removes
  people at Profile → Your team (`TeamCard`, actions resolve the owner from
  the SESSION, never the request); staff do the same from the owner's
  slide-out on Members. Adding is one transaction (seat count + write, so
  two adds can't overfill) and reuses a FORMER member's record for that
  email — an email with a current membership of its own is refused.
  Removing cancels the teammate and moves the link to `formerTeamOwnerId`.
  Teammates see whose membership they're on and no billing. Invitation and
  removal emails are in member-templates.ts.
- **Otherwise a Geekdom membership is one person**: one `members` record, one
  Firebase login. Staff add, edit and deactivate members at
  `/portal/admin/members` ([members-manager.tsx](components/admin/members-manager.tsx),
  [member-actions.ts](lib/admin/member-actions.ts)) — borrowed from
  next-angels' CRM: search + status/sign-in/tag filters, a slide-out
  per member that reads as a RECORD first (Linear's side panel: email and
  status under the name, then BILLING (a box: Club, each Coworks plan
  with its price and next charge, card, mailbox; then payments, one line
  each) / PORTAL (sign-in, getting started once opened, invitation, terms)
  / Membership / Member / Staff only / Team — what staff open a member for
  first, the editable record after (Jesse, December 2026: the old "at a
  glance" strip only repeated those sections, and went). ADDING keeps
  Member first. **READ FIRST, EDIT ON PURPOSE** (December 2026): Billing
  and Portal act at once; Membership, Member and Staff only open as facts
  with an "Edit" that turns them into fields and brings Save/Cancel — so
  nobody wonders whether a button needs saving. Saving keeps the drawer
  open on the record ("Saved." under Membership). The header carries the
  phone (from the application), "Application ↗" and "Directory profile ↗";
  Portal has a Directory row (listed, headline, topics); a team's people
  sit after Portal; **History** closes the panel — the application and its
  decisions, the record's dates, and the activity log about them
  ([member-history-actions.ts](lib/admin/member-history-actions.ts)).
  Reading, the footer steps through the list as shown (‹ 14 of 71 ›, j / k
  outside a text field) — not while editing. Label left and control right, nothing folded; the cursor
  only jumps into Name when ADDING; Save stays disabled until something
  changes, and Cancel reads Close), staff-only tags and notes, and each person's login
  state (no login / never signed in / last signed in) from ONE paged
  `listUsers`, not a lookup per member.
  - **Adding a member creates their Firebase login** (no email sent), which
    is what lets them in once self sign-up is off. Fixing an email MOVES the
    login rather than making a second one.
  - **Deactivate = status** — `inactive` (labeled **Paused**: stepping
    away, expected back) or `canceled` (left). The record stays, access ends
    on their next request, and they move to a folded **Former members** list
    (like past events); a search that matches one opens it. Past due stays
    current — a failed card isn't leaving. A Stripe-billed member's status is
    Stripe's and isn't editable here.
  - **Ending a membership, and why** (Jesse, November 2026 —
    [membership-exit.ts](lib/membership-exit.ts)). Three ways, one record
    (`MemberDoc.cancellation`: by, how, reason, note, at), shown in the
    slide-out as "Leaving"/"Left":
    - **The member** cancels in Manage billing → Cancel membership (at the
      end of the paid period). The EXIT SURVEY sits on that screen: one
      optional question — "Before you go — what's the main reason?" — as
      one-tap answers (`EXIT_REASONS`, stable ids), and an optional
      "Anything we should know?". Never blocks the cancel, never pleads,
      never offers a discount (nothing salesy). Logged with the member as
      the actor. Undoing clears it.
    - **Management, Stripe-billed**: the Billing panel's "Cancel
      membership…" (`cancelClubBilling`) — END OF PAID PERIOD (undo with
      "Keep their membership") or TODAY (no refund) — with the same
      reasons. It was a trip to Stripe's dashboard. The webhook sends the
      member the same emails as their own cancel.
    - **Management, not on Stripe** (Enterprise, complimentary, imported):
      changing Status asks why (Paused/Canceled) and EMAILS THEM by
      default — "has ended", "is paused" (`membershipPausedEmail`) or
      "active again" (`membershipActiveAgainEmail`) — with a switch to
      skip it. It used to lock them out without a word.
    The webhook clears an old reason when a subscription is live and not
    ending (they stayed, or rejoined). Tested end to end on the sandbox.
    **A team's people are told too** ([team-notify.ts](lib/team-notify.ts),
    `teammate*Email`): access ends on <date> (owner cancels at period
    end), continues (they undo it), has ended, is paused, is back — from
    the webhook and from staff saving the owner (under the same "email
    them" switch, which then reads "…and their team"). The emails name the
    TEAM (company, else "<owner>'s team"), never the owner's billing, and
    nothing goes out for past due — teammates keep access, and it would
    expose the owner's card. Tested on the sandbox: two teammates got
    ends → continues → ended; a staff pause reached the teammate.
    The staff preview's sample billing drawer has the exit survey too
    (answers go nowhere).
  - **One "View" filter** (all current / past due / never signed in / no
    login) — not separate Status and Sign-in dropdowns, which read as
    contradicting each other. **Paused / Canceled / All former members**
    (Geekdom, November 2026) show former members in the main table, and
    the fold below goes away; a **Plan** filter (Solo / Team / Enterprise)
    sits beside it — a teammate counts under their team's plan.
  - **Record ids are auto ids that never change**; email and
    `stripeCustomerId` are fields, looked up by value. The webhook finds a
    member by customer-id doc, then the `stripeCustomerId` field, then (at
    checkout) the email — so a staff-added or imported member who later pays
    is linked, not duplicated. Only a total miss creates a `cus_`-keyed doc.
  - Join dates are stored at noon Central (midnight UTC is the day before
    here).
- **THE TERMS OF MEMBERSHIP ARE AGREED BEFORE THE PORTAL OPENS** (Geekdom,
  November 2026; [lib/terms.ts](lib/terms.ts)): a REQUIRED switch, "I agree
  to the Terms of Membership" + "Read them ↗", on the welcome flow's own
  Terms step (step 3, with the directory switch). Recorded as `MemberDoc.terms` {version, acceptedAt} by
  `acceptTerms` (member from the session). **The gate is the SERVER**:
  every member page calls `requirePortalMember()`
  ([lib/portal/gate.ts](lib/portal/gate.ts)), which sends a member without
  the CURRENT version to /portal/welcome — a forged welcome cookie can't
  skip it (tested); sign-in also withholds the cookie until terms are
  current. Profile's membership panel shows "you agreed on …" and the
  link; the admin slide-out has a Terms row.
  **MANAGEMENT PUBLISHES THE TERMS FROM THE ADMIN** (Site content → Terms,
  `/portal/admin/terms`, `site.claims`; Jesse, December 2026 — no developer
  needed). [lib/terms-server.ts](lib/terms-server.ts): `termsVersions`, one
  doc per publish (the Field Notes rich-text allowlist as JSON, version,
  kind, note, who, when) and a private draft in `settings/termsDraft`.
  **A new version** (dated, e.g. `2026-12-03`) asks every member to agree
  again — "What changed" is required and members read it; **a small fix**
  keeps the version, so nobody is asked again; older texts stay in the
  history. /terms shows the newest text (in its legal-page shape — each
  heading a section; title and intro stay in code), else its built-in text,
  which is version `BASE_TERMS_VERSION` and the editor's starting point
  ([lib/terms-builtin.ts](lib/terms-builtin.ts), captured from the page).
  `currentTermsVersion()` (cached 60s, tag `terms`) is the one source —
  `termsCurrent(t, version)` takes it everywhere: the gate, sign-in, the
  welcome flow, Profile, the slide-out, the Overview, the reminder.
  **A member who already finished the welcome goes to `/portal/terms`**,
  one page (what changed, the terms, "I agree" → back into the portal,
  welcome cookie restored), not the whole welcome flow; proxy.ts lets
  `/portal/terms` through. The editor is the admin's shared
  [rich-editor.tsx](components/admin/rich-editor.tsx) (the research
  write-up uses it too). Tested end to end on the PREVIEW database. NOTE:
  the built-in text's "Changes to these terms" promises to EMAIL members
  before a material change — publishing doesn't email anyone yet.
- **THE WELCOME FLOW IS REQUIRED** (Geekdom, November 2026) — no "Skip",
  no "Set this up later". Profile needs a PHOTO, a HEADLINE and "ABOUT YOU"
  (≥20 characters; links optional). **A CARD ON FILE IS REQUIRED, AND NO PRICE
  IS SHOWN** (Geekdom, December 28, 2026; [card-rule.ts](lib/portal/card-rule.ts)):
  the Membership step CONFIRMS the card Stripe has ("Yes, use this card" /
  "Use a different card") or asks for one, COMPLIMENTARY MEMBERS INCLUDED;
  only teammates are exempt, and an expired card is no card. `finishWelcome`
  enforces it on the server. ("Add it later" was built and dropped the same
  day: Geekdom wants billing set up at onboarding.) Stripe unreadable is its
  own answer ("Try again"), never "add a card". Members know their price
  before they're invited, and the one shown was wrong for 21 of 77; Profile
  and Manage billing show the CLUB's price only (`clubItemOf`), real amounts
  are on the invoices. SAVING A CARD DOESN'T START BILLING: Management does, except that a complimentary member's is scheduled for the day their free period ends (Tags & perks). **MEMBERS NEVER READ
  "COWORKS"** (Jesse, same day) — it's the admin's word for the old billing;
  say what happens to their membership instead. Admin screens keep it. **ONE QUESTION PER
  SCREEN** (Jesse, December 2026: the profile step asked for seven fields,
  two switches and the Terms at once — "really busy", and it's the first
  thing a member sees): 1 Your photo (photo + headline, beside the
  directory row they make) · 2 About you (about + "Ask me about"; SAVES
  the profile) · 3 The terms (list me in the directory, website/LinkedIn
  optional behind "+ Add", agree; SAVES the agreement) · 4 Membership ·
  5 You're in. Every step fits 1440×780 with Continue in view (measured
  for a member: 703 / 742 / 595px). Don't fold them back into one screen.
  A member who stops partway COMES BACK TO THE FIRST STEP THEY HAVEN'T
  FINISHED (`startStep`, worked out on the welcome page from what's SAVED
  — an application prefill doesn't count). The photo line is "Your face —
  a selfie is fine." (a logo defeats the directory; a headshot isn't
  needed).
  **proxy.ts is the
  gate**: every member-portal page (not /portal/admin, not the welcome
  page) redirects to /portal/welcome until the `gk_welcome_seen` cookie is
  set — by finishing (30 days), or at sign-in after launch for anyone who
  already finished. Typing /portal/directory can't skip it. Sized for a
  MacBook Air: compact header (`PortalPage compact`). The
  staff preview requires the same fields; its photo is shown locally
  (`PhotoField local`) and never uploaded.
- **WELCOME AT EVERY SIGN-IN IS OFF** (Jesse, December 2026, for the
  launch). `WELCOME_EVERY_SIGN_IN` in [lib/onboarding.ts](lib/onboarding.ts)
  was on while only Geekdom staff had access, so everyone walked through
  it at each sign-in to give feedback (staff without a membership get a
  PREVIEW — nothing saves; step 2 has a "Preview as" switch). Off, only a
  member who hasn't finished it, or hasn't agreed to the current terms, is
  sent there; everyone else gets the `gk_welcome_seen` cookie at sign-in
  (app/api/auth/session). Staff can still open /portal/welcome to see it.
  Turn it back on only for a staff feedback round, never with members in
  the portal.
- **The WELCOME FLOW comes first** ([/portal/welcome](app/portal/welcome/page.tsx),
  [welcome-flow.tsx](components/portal/welcome-flow.tsx)): the dashboard
  redirects a member there until `onboarding.welcomedAt` is set (finished,
  or "Set this up later" — remind, don't block; staff are never sent).
  1. **Your profile** — PHOTO ([photo-actions.ts](lib/portal/photo-actions.ts):
     shrunk in the browser under the 1MB action limit, re-encoded by sharp
     to a 512px square WebP with EXIF/GPS stripped, on Blob at
     `members/{id}/`; stored as `MemberDoc.photo`, NOT inside `profile`,
     which saves replace whole; NOT brand-graded — it's a person's own
     picture), headline, bio, website, LinkedIn.
  2. **Your membership** — on a team (owner pays, nothing to do), else the
     card on file: confirm, change or add (above). Before deciding it AUTO-LINKS them to their Stripe customer
     by email ([lib/stripe/link.ts](lib/stripe/link.ts): best of several —
     active subscription, then valid card, then newest; a Club
     subscription — our prices or a product named "Club Membership" — is
     recorded as theirs; Coworks' other plans are NOT). Read-only on Stripe.
  3. **You're in** — directory, rooms, the basics, the dashboard.
  The dashboard's billing reminder is a backstop for a card that expired or
  was removed before Club billing starts. The profile's billing
  panel shows the real "Add a card" for them — the sample billing is only
  for staff previews now.
- **BEYOND THE PLAN PRICE — all card, Management only, logged**
  ([lib/stripe/extras.ts](lib/stripe/extras.ts); Geekdom, November 2026):
  - **Enterprise: a custom monthly amount, card autopay** — the team
    slide-out's Billing: a subscription on the owner's card priced inline
    against the "Club Enterprise" product (`STRIPE_PRODUCT_ENTERPRISE`),
    today or on a date; changing it applies from the next bill.
    `TeamDoc.monthlyCents` is the record.
  - **Mailbox, $50/month** (`STRIPE_PRICE_MAILBOX`, lookup
    `club_mailbox_monthly`): the member slide-out's Mailbox row. The
    PARTIAL MONTH IS CHARGED at once (an item on the payer's subscription,
    `always_invoice`). NOT free for complimentary members — their
    subscription is paused, so the mailbox gets its OWN subscription
    (`kind: mailbox`); a future perk tag making mail complimentary would
    pause that one. A teammate's goes to the owner. `MemberDoc.mailbox`.
    **A mailbox subscription is never the membership**: isClubSubscription
    and the webhook skip it (it would otherwise become their
    stripeSubscriptionId); the money row counts it as revenue, not a member.
  - **Every billing ACTION lives in one strip at the foot of the Billing
    box**, inside its border (Jesse, December 2026 — "New invoice" sat
    outside the box, Start Club billing above Payments, Cancel below them):
    Start / Keep / Cancel Club billing, Add or Remove mailbox, New invoice
    — each opening its form or review in place. The Mailbox ROW shows only
    the fact (`MailboxControl showFact={false}` sits in the strip). On a
    view-only copy Management sees the money actions with "Available on the
    live site…"; Staff see no strip.
  - **Review before money moves; visible before launch** (Jesse, December
    2026): "New invoice…" → lines → **Review** (`previewOneOffInvoice`,
    read only): who pays (a teammate's goes to the owner), the card, the
    due date, lines and total, and the EXACT email they'll get (receipt or
    invoice, rendered in a sandboxed iframe) — then a button that names the
    act ("Charge $1,200 to Visa •••• 3987"). The form reads in order —
    "What it's for" (lines, total), "How they pay" as two CHOICES (square
    markers, never button-shaped: a black "Charge their card now" toggle
    above Review read as the action itself), then ONE button, "Review
    invoice →", beside "Nothing is charged or sent yet." On a VIEW-ONLY copy
    (staging) Management still sees the Mailbox option and the whole
    invoice form and review; only the final step is off, saying it's
    available on the live site. Staff see neither. **Adding a mailbox has
    the same review** (`previewMailbox` → `mailboxPlan` in extras.ts, read
    only): billed to whom and on which card, what's charged TODAY (the rest
    of the period, pro rata, when it rides a billing Club subscription;
    else $50 on its own, and why), what the monthly bill becomes, and the
    receipt — then "Add mailbox · charge $46.77 to Visa •••• 4242".
    Removing (no money moves) keeps a one-line confirm. **Club mailboxes
    start JANUARY 1, 2027** (`CLUB_MAILBOX_FROM` in lib/transition.ts —
    Geekdom: $50 from then; until then mailboxes stay on Coworks at $20):
    before it, the review says so and `addMailbox` refuses. The webhook's
    receipt names that first partial charge "Mailbox · the rest of this
    month" (identified by STRIPE_PRICE_MAILBOX — a subscription line's
    metadata is the subscription's, not the item's).
  - **One-off invoices, card only** (a company event in the space): the
    slide-out's "New invoice…" — lines, then CHARGE the card on file now,
    or SEND it (due in 7/14/30 days, `invoiceEmail`) to pay with Pay now in
    the portal — members still never see Stripe's pages. A teammate's
    goes to the owner. Billing lists name it by its description, the
    receipt says what it was for (`receiptItem`), and a declined one-off
    doesn't send the "membership payment failed" email.
  - Tested on the sandbox (removed after): Enterprise $2,500 → $3,000; a
    teammate's mailbox on the owner's bill ($50 now); a $1,200 one-off
    charged; a $450 one sent (open, due in 7 days, shown in their
    billing); a no-plan member's mailbox on its own; money row $3,100,
    1 paying. **At launch, Production needs** the live `STRIPE_PRICE_TEAM`
    ($500), `STRIPE_PRICE_MAILBOX` and `STRIPE_PRODUCT_ENTERPRISE`.
- **Staff's Stripe panel** in the member slide-out
  ([stripe-actions.ts](lib/admin/stripe-actions.ts)): Club billing, card
  on file, any OTHER plan they pay (Coworks), "Open in Stripe"; **Link**
  — NOT a search box any more (Jesse, December 2026: "why are they having
  to do this when we have access to all the stripe data"): an unlinked
  member reads "No billing yet · they add a card when they first sign in"
  (the welcome flow's billing step), and `stripeSuggestion` looks in
  Stripe itself — email in any capitalization, then Coworks' saved
  first/last name — offering ONE likely match ("by name") for Management
  to confirm with **This is them**. It never links by itself (names
  collide); customers linked to another member are skipped; nothing found
  shows nothing. **Start Club billing** on the card
  on file, today or ON A DATE (Stripe `trial_end` — nothing charged
  before it; never inside a complimentary period). Staff handle the
  switch from Coworks: start on the day the Coworks plan ends, then end
  it in Coworks. Logged.
  - **MOVE TO CLUB BILLING** (December 2026; `moveToClubBilling` /
    `previewMoveToClub` in stripe-actions.ts). 42 members pay "Club
    Membership" through a subscription COWORKS made (Stripe `application`
    = the Coworks app) — "Start Club billing" refuses them, since they
    already have a Club plan. The Billing box marks such a plan "set up by
    Coworks" and offers **Move to Club billing…**: a REVIEW (now / from
    <date> / also ends — e.g. a $20 Coworks mailbox; read only, shown on
    view-only copies), then one click that creates the site's subscription
    at the plan's price, on the Coworks plan's card, with `trial_end` = the
    moment the Coworks plan would renew (nothing charged before), sets the
    Coworks plan to `cancel_at_period_end` and MARKS it
    (`metadata.geekdom_moved_to`), and points the record at the new one
    (`movedFromCoworks`). If marking fails, the new subscription is
    canceled — never two. **A moved plan is nobody's**
    (`isMovedSubscription`): not Club billing, not "still on Coworks", and
    the WEBHOOK IGNORES IT — otherwise its winding down would email "set to
    end", then "has ended", and cut the member's access. **A Club plan
    Coworks made counts as still on Coworks** in money.ts until it's
    moved (the Overview's count went 27 → 45 with it; `isSiteSubscription`
    tells ours from Coworks'). Tested on the sandbox end to end: same
    moment, $0 charged, record moved, mark set.
  - **A MOVE NEVER RAISES WHAT THEY PAY, OR CHARGES ON THE SPOT**
    (December 28, 2026; [move-check.ts](lib/stripe/move-check.ts)). It used
    to compare list prices only: NINE members have a Coworks discount that
    makes the Club free ($0, or $50 with a mailbox), and moving them would
    have started $100 a month. Found before anyone was moved. `checkMove`
    refuses a discount (plan, item or customer), a higher Club price, a
    complimentary tag running here, a plan not billed monthly, and one
    renewing within the hour (it would charge at once and couldn't be
    undone). The Move page and the move itself both call it, so the list
    and the button can't disagree. The review shows "Pays now" and "Will
    pay"; UNDO is in the slide-out too, until the first charge. Live on the
    day: 32 ready (all same price), 10 to talk to, 3 for Geekdom to decide.
  - **The Move page opens at once, then fills in** (December 28): it reads
    billing live from Stripe and is NEVER cached — it decides what people
    are charged. 75 requests ran mostly one after another (10s); what can
    run together does (`each`, 12 at a time, ~2.7s), behind a Suspense
    "Reading everyone's billing…" line. Same answers as before, compared
    on live billing.
  - **MOVE FROM COWORKS — TEMPORARY** (December 2026; Launch tasks → **Move from
    Coworks**, `/portal/admin/coworks`, [coworks-move.ts](lib/admin/coworks-move.ts),
    [coworks-move.tsx](components/admin/coworks-move.tsx)). The admin team
    wanted the least-friction way over, and the answer is that **nobody
    needs to log into Coworks**: Coworks' billing is subscriptions in
    Geekdom's own Stripe account, so the move ends them from Stripe. One
    page, one live read, everyone billed by Coworks in four groups: **Ready**
    (one click, or **Move all** after a review list), **Moved** (Club billing
    starts on the date shown; **Undo** until that first charge), **Need a
    conversation** (each says why), **Need Geekdom's decision** (Club
    members on a different Coworks plan, like Community: moving them changes
    what they pay). **Draft the heads-up email** opens a composer draft
    addressed to the ready members ("same card, same price, nothing to
    do"); Management sends it. The Overview's Coworks row links here.
    Live read, December 17: **42** members on a Coworks "Club Membership"
    plan (not 18 — 24 records had NO subscription on file, because Coworks
    set their Club plans up after we linked them; the move now FINDS the
    plan itself), of which 38 are one click; 4 need a conversation; 3 need
    a decision. A **Coworks mailbox at the Club's price moves too**, as a
    Club mailbox on the same new subscription (only extra, same amount,
    renewing on/after `CLUB_MAILBOX_FROM`). **Undo** restores the Coworks
    plan, cancels the site's, and clears a carried mailbox — with both
    plans in `stripeQuiet` for 15 minutes so the webhook doesn't read it as
    the member leaving and coming back. Tested on the sandbox in the
    browser: Move all (one with no plan on record + a mailbox, one plain),
    Undo, the heads-up draft. **DELETE WHEN DONE**: the page folder,
    lib/admin/coworks-move.ts, components/admin/coworks-move.tsx and the
    sidebar line in lib/portal/nav.ts, together. The admin rail's rows are
    30px (`py-[5px]`) and its group gaps 8px so it still fits a 900px window
    with this link in it (measured 770px of rows in 687px before).
  - **Billing history** under it (Jesse, November 2026 — Management had
    to open Stripe to see whether someone paid): the member's OWN Manage
    billing list — same read (`getBilling`, via `memberBilling`), same
    rows ([invoice-row.tsx](components/portal/invoice-row.tsx), shared
    with billing-live.tsx) — Upcoming, Paid/Due/Void, PDF and receipt,
    "Last paid …", a dashed past-due line. READ ONLY for every admin: no
    Pay now, nothing that moves money. This is the answer to "view the
    portal as a member" for billing; a full view-as was weighed and not
    built (members' actions resolve from the session).
- **The Overview's money row is MANAGEMENT ONLY** (`members.money`;
  [lib/stripe/money.ts](lib/stripe/money.ts)): monthly recurring
  revenue, collected in 30 days, past due (owed, failed charges). From
  STRIPE, Club subscriptions only (`isClubSubscription` — the account
  also bills Coworks' other plans); paused (complimentary) and
  not-yet-started billing are counted apart, not in the revenue. Cached
  5 min, keyed by test/live mode; it streams under Suspense and says
  "SANDBOX" on test keys, which staging and localhost have until launch.
  Tested on the sandbox with a throwaway subscription (removed): $100,
  1 paying, +$100 collected; Staff don't see the row.
  - **Testing billing against the sandbox webhook**: the sandbox's
    webhook points at STAGING, which reads the LIVE database. A test
    subscription WITHOUT `metadata.plan`, and a member record added only
    after its events land (deleted before cancelling), passes through it
    untouched.
- **First-login onboarding is a checklist, not a tooltip tour**
  ([lib/onboarding.ts](lib/onboarding.ts), `OnboardingPanel` on the
  dashboard): check your profile, see the directory, find an event, join
  Slack (only once the invite link is set), know the basics. Each step's
  link marks it done and goes there; Skip marks it without going; "Not now"
  folds it to one line; finished, it never shows again. Saving a profile
  ticks the profile step. Progress is `MemberDoc.onboarding` (follows them
  across devices; staff see it in the member slide-out). The first visit
  says "Welcome", every later one "Welcome back". Members only.
- **The launch invitations are sent in waves from /portal/admin/members/invitations**
  ([lib/invitations.ts](lib/invitations.ts)): pick a wave (not invited yet,
  haven't signed in, everyone, or a tag), tick or untick people, and see
  the email exactly as it renders — every admin reviews it there, so there
  is no preview send (one existed and was removed). **LIVE FOR LAUNCH**
  (December 2026): `INVITES_LIVE` is true; Management sends, nothing goes
  out on its own, and false locks the waves again. A wave sends at most 40 per click, one at a time,
  skipping anyone already invited or signed in, and stamps
  `portalInvitedAt`. The email (`portalInviteEmail`) tells them they're
  listed in the directory and where to change it — the directory is
  opt-out, so that line must stay.
  **One member at a time, from the slide-out's Portal section** (Jesse,
  December 2026; [member-email-actions.ts](lib/admin/member-email-actions.ts)):
  "Send invitation" (then "Resend") sends the same email and stamps
  `portalInvitedAt`, so waves skip them — EVERY admin. "Send a reminder" under Terms sends
  `termsReminderEmail` ("our terms have changed") only to someone who has
  signed in and hasn't agreed to the current version — a first visit asks
  anyway. Both confirm first, stamp the record, and log.
- **Geekdom's Airtable is imported by script**, not by hand:
  `pnpm import:airtable "<MASTER - ALL.csv>"` is a DRY RUN (counts
  only, names the database); add `--commit` to write
  ([scripts/import-airtable.mjs](scripts/import-airtable.mjs)). The CSV is
  the Airtable view's "Download CSV" — real people's details, so it lives
  OUTSIDE the repo. "Recommendation" is the initial review's call and
  "Status: Approved" + "Response Sent" the team's, so: approved + sent →
  approved application + ACTIVE Solo member (joined the day the response
  went out, login created unverified like "Add a member", profile seeded
  from the application — headline = the "brag" cut to 160, bio = what
  they're building — LISTED); approved but never told, and recommended
  Approve → team review; recommended Deny (never told) → initial review
  with the recommendation in the notes, so the decline email goes out
  through the workflow; "Banned Camp" → banned. NO EMAIL IS SENT.
  Re-runnable: an email already imported, or an existing member, is
  skipped. First run (November 2026): 74 rows → 53 members.
  **UNTIL LAUNCH GEEKDOM STILL DECIDES IN AIRTABLE** (new applications
  arrive there too — /apply isn't on geekdom.com yet), so RE-RUN the import
  with each fresh export (`pnpm import:airtable "<CSV>"`, then `--commit`).
  A re-run moves an application still OPEN here forward to Airtable's
  answer — never back, never one staff decided here. **"Denied" + Response
  Sent → declined** (the no already went out; the first run had put 14 of
  them in Research, where a decline would have emailed a second no). ALL-
  CAPS names are tidied ("GABRIEL SALINAS" → "Gabriel Salinas"), and so
  is an all-caps word of four letters or more in a mixed name ("Akilah
  LITTLEJOHN" → "Akilah Littlejohn"); DJ, AI and III stay as typed. Second run (December 2026, 97
  rows): 14 approved → members (71), 14 → declined, 6 new. Third run (Dec 3, 101 rows): 4 new
  (2 to team review, 2 to research), nothing else changed. Fourth run (Dec 7,
  105 rows): 6 open applications approved in Airtable → members (77), 3 →
  declined, 4 new (3 to team review, 1 to research). Fifth and FINAL run
  (Dec 28, 123 rows, before launch): 18 new (6 to team review, 12 to
  research), members unchanged at 77; a dry run after it finds nothing
  left. Close the Airtable form after this. Every run now LISTS
  who each change is about after the counts, dry run included.

**Conference rooms (Phase 4) are booked in the portal** — `/portal/rooms`
("Book a room" in the member nav), run from `/portal/admin/rooms` (Members
→ Rooms). [lib/rooms/](lib/rooms/).
- **The rules are in [rules.ts](lib/rooms/rules.ts)** (Jesse's call,
  November 2026; Geekdom can change them): 30-minute steps, **4 hours at
  most per booking**, **NO WEEKLY LIMIT** (it was 4 hours a week), **one
  week ahead, rolling** (today + 6 — not "this calendar week", so a Friday
  can book Monday; it was 14 days), one room at a time per member,
  instant (no approval), **EVERY DAY, 8 AM – 6 PM** (`BOOKING_WINDOW`,
  enforced server-side; it was 7 AM – 9 PM). **Weekends are bookable**
  (Jesse, November 2026 — it was Monday to Friday, set around staff
  hours): the space is open 24/7 and booking needs no staff. Never say
  "Closed" about a day — the building doesn't close; a day the rules
  ever take off reads "Not bookable". Outside the hours, members email
  club@ (the page says so) and staff block the room for them — blocks
  can go at any hour. Central time throughout; the
  schedule shows the window, anything outside it is in the admin's table.
- **Members ADD TIME to their own booking** (`extendMyBooking`): "Add time"
  on each booking under Your bookings, in 30-minute steps while the room is
  free right after it — up to 4 hours in all and the window's close. Same
  slot locks and transaction as booking; no email (the page says what
  changed); `extendedBy` records it.
- **No double booking, by construction**: every 30-minute slot a booking
  takes is a doc, `roomSlots/{roomId}_{slotIso}`, created in the booking's
  transaction — two members racing for a slot, one wins (tested). One room
  at a time the same way: `roomWeeks/{memberId}_{sunday}` holds a member's
  slots that week, so their bookings can't overlap (it no longer caps
  hours). Cancelling deletes the slots. The page's free/busy is a convenience;
  `bookRoom` re-checks everything.
- **Every admin (every role) can book too**, as themselves, under
  the same rules — `bookerFor()` in [rooms.ts](lib/rooms/rooms.ts), id
  `staff_{uid}`, no members record (which would put them in the roster,
  directory and counts). Staff who are also members book as the member.
- **Members see free and booked, never WHO**; staff see names. The optional
  "what's it for" note is staff-only.
- **Staff can block time — and a block says WHO IT'S FOR** (`heldFor`):
  **Myself** (the staff member's name on the schedule), **An event
  request** (from /club's Host an event — linked both ways: the event
  request page has a "Rooms" card listing its holds and "Hold a room",
  which opens this form already linked, `?inquiry=`), or **Something else**
  (a Geekdom event, maintenance — the note says what). Up to 12 hours, any
  day, any hour. Staff also cancel any booking; cancelling a member's emails
  them (with an optional reason). A member cancelling their own gets no
  email; booking sends a receipt ([room-templates.ts](lib/email/room-templates.ts)).
  Staff actions are in the activity log ("Rooms"); member bookings aren't.
- **The rooms are Geekdom's four conference rooms** (their floor plan,
  December 2026): **Weston, Longo, Weinkrantz, Miggie Smalls**. They were
  Thanksgiving placeholders (Cranberry, Cornbread, Pumpkin, Harvest), and
  KEEP THOSE IDS (`room-cranberry` = Weston, `room-cornbread` = Longo,
  `room-pumpkin` = Weinkrantz, `room-harvest` = Miggie Smalls) — ids never
  change under a booking; a booking keeps the name it was made under. SEATS
  ARE STILL PLACEHOLDERS (10/10/20/20) and equipment is blank until Geekdom
  confirms them; descriptions say where each room is. The plan also has four
  CALL ROOMS (Jones, Dizon, Nathani, Martinez) — not bookable yet, pending
  Geekdom's rules — and Japhet, the podcast studio (staff, not booked).
  `DEFAULT_ROOMS` in [rooms.ts](lib/rooms/rooms.ts) is the list until the
  first admin save writes all four down.
- **The admin Rooms page is LIVE**: it re-reads every 15 seconds while on
  screen and when the tab comes back ("Live · updated 2:14:05 PM"),
  paused while a slide-out is open — a member's booking appears without a
  reload (tested). Polling `router.refresh()`, not a database listener:
  the page's reads are server-side and uncached, so this needs no client
  database access or security rules.
- **The day picker is the admin's 7-day strip** (Jesse, November 2026 —
  both sides read the same): seven tiles in one row, weekday · date · one
  line, the selected day in Graphite, today a Clay rule under its tile.
  The member's strip is TODAY + 6 (the rolling horizon), so it has no ‹ ›
  arrows — nothing past it can be booked. Weekends are ordinary days in
  it (Jesse: they read "Closed" for a day, and the building doesn't
  close). The line under a day is the member's OWN: a Clay square
  and "Your room" (square only on a phone) — never anyone else's count.
  A `?day=` outside the strip opens today. Earlier tries: a row of
  14 tiles, a labeled week-by-week calendar, two rows starting today, a
  Monday-to-Friday calendar one row per week. The phone tab bar sizes to
  its items (it was a fixed four).
- **The admin Rooms page is a work tool, and a calm one**: one column —
  a WEEK STRIP picks the day (Sun–Sat, a count only on days with
  bookings, ‹ › by week, Today), the date with its
  numbers in ONE LINE ("1 booking · 1 hr · Weston busiest"), the
  day's reservations as a table (ended rows faded, "In use" on what's
  happening now), then the room-by-room schedule. The rooms and the rules
  are settings, so they live in a "Rooms" slide-out, not a side column. A
  four-box stats row and an always-on rooms/rules column were tried and
  made the page busy. One query for the week (`bookingsBetween`).
- Availability reads are uncached on purpose — a stale "free" would send a
  member into a conflict.

**Member resources are edited in the admin** (`/portal/admin/resources`,
under Members; `settings/memberResources`, [lib/content/member-resources.ts](lib/content/member-resources.ts)):
the Slack invite (the dashboard's Slack tile), the Wi-Fi network and
password, the hours, the resource links and the FAQ on /portal/resources —
what used to need a developer. Before the first save the portal shows the
text it shipped with (data/mock/portal.ts), and the first save writes it all
down, so there is no "copy from the site" step. Every save is a TRANSACTION
over the one doc: the links and the FAQ are arrays, and two staff saving at
once would otherwise each write a copy missing the other's change. The
Wi-Fi password is members-only — both pages that read it check the session
first. **"What's the Wi-Fi?" is answered FROM the Wi-Fi fields**
(`faqForMembers`, matched on the question's wording) — it was its own
hand-written answer, so updating the Wi-Fi left the FAQ on its placeholder.
The admin shows that row as "From the Wi-Fi fields". A link with no address lists under "Coming soon"; FAQ "move" swaps
within its own section. **Book a room is a BUILT-IN resource** on FAQ & resources (like Slack):
always live, linking to /portal/rooms; a saved "Book a room" row (a
pre-rooms placeholder) is ignored there and badged "Built in" in the admin.
On a phone, "At a glance" (Wi-Fi with a Copy button, hours, address) comes
first, and "Still have a question?" follows the FAQ.

**Every staff change is in the activity log** ([lib/admin/activity.ts](lib/admin/activity.ts),
the `activity` collection): who, what, to which thing, when — the
Overview's "Recent activity" tile and `/portal/admin/activity` (filter by
area). Call `logActivity(user, …)` AFTER a write succeeds; it never throws,
so a lost history line never refuses the edit. A new admin write should log
too. Not every save: a Field Note's draft autosaves every 30s, so drafts log
when created, published, unpublished, featured or deleted — not per save.
One `orderBy("at")`, filtered after the read, so no composite index. Also logged:
**an application's write-up and a request's staff notes** — THAT they changed, never
the text (notes about a person stay on their record), and only when they
actually changed; **every CSV export**, with its row count (the one action
that takes personal details off the site); and **a Stripe payment that
makes someone a member**, with "Stripe" as the actor, once per payment
(guarded against Stripe's redeliveries).

**The public pages' WORDS are edited in the admin** (Site content → Site
copy, `/portal/admin/copy`) — the scope of work's CMS promise, "maintain
website content without developer assistance" (November 2026).
[site-copy-fields.ts](lib/content/site-copy-fields.ts) lists every field
(121, on Home, Club, Studio, About, Contact and Apply's header): its page,
section, label, a character limit sized to its slot, and its DEFAULT —
the text the page shipped with. `settings/siteCopy` holds only the EDITS;
pages read `getSiteCopy()` ([site-copy.ts](lib/content/site-copy.ts),
cached 60s with a tag, falls back to the defaults, so a build without
credentials renders today's site word for word).
- **Words, not layout.** One field per heading, paragraph or list (one item
  per line). Section order, photos, prices and plans, email addresses and
  the street address, page titles and search descriptions, the members
  letter and terms/privacy stay in code — the screen says so at its foot.
- **A new public text goes in the registry** with today's wording as its
  default, and the page reads it through `t("page.section.field")` — never
  a string typed into the JSX again on those six pages.
- **Small rules survive edits:** the homepage headline keeps its hand-set
  line breaks only while it's the shipped line; a closing "?" on the
  homepage close stays Clay; Apply's last word stays Clay; "San Antonio"
  never splits in /club's headline; About's `{years}` is filled in (a save
  without it is refused).
- **Saving the original back, or "Reset to original", removes the edit**,
  so the field follows the code's default again. Every save is a
  transaction over the one doc, logged ("Site copy" in the activity log).
- Tested: all 121 defaults render on their pages unchanged; an edit is live
  on the page at once, an over-limit edit is refused, reset restores it.
  /club's clubhouse line used to read "the historic The Rand Building" —
  the default now says "the historic Rand Building".

**Site content edited in the admin: `events` and `portfolio`**
([lib/content/](lib/content/)). The pattern, for anything added next:

- **Read through `unstable_cache` with a tag**, not `"use cache"` — this app
  doesn't enable `cacheComponents`, and turning it on would forbid the
  homepage's `revalidate` export. The cached function THROWS on error so a
  failure isn't cached as the answer.
- **Give every cache an expiry, never "forever".** The live site, previews
  and local dev share ONE database but each keeps ITS OWN cache, and
  `updateTag` clears only the copy the save was made on — so Wi-Fi edited
  on one copy stayed old on the others indefinitely. Member resources
  expire in 60s, portfolio and Field Notes in 5 min, events in an hour.
  Changing an existing cache's options doesn't retire entries already
  stored: bump its key (`:v2`) when you do.
- **Fall back to the static data in `lib/site.ts`** when the collection is
  empty or Firestore is unreachable, so `next build` without credentials
  still renders the page (tested: `/` stays `○ 1h`). The static lists are
  the fallback and the seed ("Copy from the current site"), not the source.
- **Write with `requireAdmin()` → zod → Firestore → `updateTag(tag)` +
  `revalidatePath` for every PUBLIC page that renders it + `refresh()` for
  the admin page itself** (see Repo gotchas). `updateTag`, not
  `revalidateTag`: it's the Next 16 read-your-own-writes call in a server
  action; `revalidateTag(tag, "max")` serves the stale page once more.
- **An event's host is shown on the site** ("Hosted by …" under the title,
  homepage and dashboard) when it isn't Geekdom — so it stays OUT of the
  title. Past events sit in a closed `<details>` in the admin. No event
  search yet: worth adding once the past list runs to dozens.
- **Dropdowns never move the page they're in.** The Combobox opens upward
  when there's no room below inside its scroll container FOR THE LIST IT
  HAS (it measured against the 240px cap, so a one-option list near a
  slide-out's foot flipped up for no reason), caps its height to
  the space it gets, and scrolls only its own list — `scrollIntoView` there
  used to lurch the whole slide-out 200px.
- **The wall's order is the admin's**: staff drag cells in
  `/portal/admin/portfolio` (native HTML `draggable`, plus Move
  earlier/later buttons, since native drag-and-drop has no keyboard path),
  saved as `order` by `reorderPortfolio`. `PortfolioWall` renders the list
  as given — don't re-add a sort by `founded` there; it would undo every drag.
- **`logoHeight` is a closed list** (`LOGO_HEIGHTS`): it's a Tailwind class,
  and a class that exists only in Firestore has no CSS.
- **Logos are uploaded to Vercel Blob** ([logo-upload.ts](lib/content/logo-upload.ts)),
  never picked from a list of other companies' files. The server rejects
  anything without real transparency (the wall is a CSS mask, so a solid
  background renders as a block) and SVGs with scripts or external links.
  Blob, not Firebase Storage, because masks are fetched with CORS and Blob
  allows it. **Pass `token: process.env.BLOB_READ_WRITE_TOKEN` to every Blob
  call:** on a `vercel link`ed machine the SDK otherwise picks up an OIDC
  credential that this store refuses in development.

## Field Notes (the blog)

**A Field Note is a CAROUSEL OF FRAMES read sideways** — Instagram-style,
Jesse's reference (Voice of San Antonio's carousels) — not a long article.
Up to 20 frames of six kinds: cover, text, photo, quote, video, author. A
new note opens Cover → Text → Author: a cover, a content frame, a close
that spotlights who wrote it.

- **The sign-off is a LOCKUP, not a logo**: the Geekdom wordmark │ "FIELD
  NOTES" in Plex Mono, bottom-right of every cover, text, quote and author
  frame (not photos or videos — it would sit on someone's picture). The
  guide gives Geekdom one wordmark, so Field Notes gets a lockup of it, the
  member portal's pattern. If Geekdom commissions a Field Notes mark, it
  replaces `Lockup` in frame-view.tsx. Red on Bone, Bone on dark.
- **Covers**: "full" (photo edge to edge, type over a Graphite scrim that
  darkens from 30% down) or "split" (photo above). Series kicker and photo
  credit in Plex Mono, title Rubik 500, dek Fraunces italic — not a serif
  headline: the guide sends headings to Rubik.
- **Text frames are Large by default** (`data-size`, ~70 words, big type,
  few words); Regular remains.
- **The author close** feeds the JSON-LD author (role, company, portrait,
  link), not just a name.
- **The one scroll effect**: the cover photo drifts ~4% slower than its frame
  as the note page scrolls off it (`.fn-drifting .fn-drift`, `--fn-drift`
  set by the scroll reader). Scroll-tied, never timed; absent in stage mode
  and reduced motion. Don't add a second. Written at `/portal/admin/field-notes`;
read at `/field-notes` (a sideways shelf of covers, newest first) and
`/field-notes/[slug]` (the note in `FrameReader`, "More Field Notes" under it).

- **The index is paged, and the hero appears ONCE.** `/field-notes` is
  the featured hero plus a grid of 8; `/field-notes/page/N` is a grid
  of 16 (`FEATURED` / `FIRST_GRID` / `PER_PAGE` in note-grid.tsx), with
  "← Newer" / "Older →" arrow links and "Page N of M". Pages 2+ head with
  the share card's hook, "Stories from the room.", the intro line and
  "Page N of M · date range" — not "Older Field Notes", which said nothing
  about what's there (Jesse's call). `/page/1` 308s to
  `/field-notes`; past the end or not a whole number is a 404. Real
  addresses, not "load more", so a crawler reaches every note. The slug
  `page` is reserved (`RESERVED_SLUGS` in schemas.ts) — a note there would
  shadow the pagination. Card dates carry the year once it isn't this one.
  `SAMPLE_FIELD_NOTES_REPEAT=N` (review builds only) repeats the samples N
  times so pagination can be seen before there are 10+ real notes.
- **The hero IS the newest note** (`FeaturedNote`): a spread INSIDE the
  page width, type left (the lockup as the page's h1 and the story's label,
  then title, dek, byline, "Read the story →"), cover photo right at 4:3.
  Not a full-width lockup row ruled off above it — that read as a second
  navbar — and not a full-bleed photo (too wide for an index; both Jesse's
  calls). Nothing on the photo, no scrim. Then ONE "More Field Notes" grid
  of 8 — a row of four with deks sat between them and was cut as a repeat.
- **The hero is the FEATURED note, else the newest.** Staff pin one live
  note with "Feature" in the admin list (`setFeatured`, one batch that
  clears every other pin); the list badges whichever note is in front.
  `featured` is a doc field, not part of the snapshot — placement isn't
  content, so it applies without a publish; unpublishing clears it.
  `indexOrder()` puts it first for both index routes; a real pin beats a
  sample's (the sample pin is "The same table, fifteen years apart").
- **The index is a magazine front**: the featured hero, then one card grid
  (`NoteGrid`). A centered lead with two stories either side
  (Voice of San Antonio's module) came first and was replaced when Jesse
  asked for the hero to be the featured post. Thumbnails are the COVER PHOTO,
  not the cover frame (it sets the title inside, so it would print twice).
- **Sample notes are review-only** (data/mock/field-notes.ts, six of them, with photos from the library and the /since-2011 wall in public/mock/field-notes/):
  `listForReaders` / `getNoteForReaders` add them on review builds
  (`ON_LIVE_DOMAIN` false), noindex and no JSON-LD. No on-page notice —
  Jesse briefs the reviewers instead, so the layout reads as it will ship. They are never written to Firestore — the live site shares its
  database with every review build that has no preview database of its own
  (see "Preview data"), so a published sample could go public — and the
  sitemap, llms.txt and JSON-LD read the real-only `listPublished`. Sample
  authors get illustrated avatars, never photos.
- **Deleting a note straight from Firestore leaves it in the public cache**
  (unstable_cache persists on disk across restarts): delete from the admin,
  which calls `updateTag`.
- **In the footer, never the nav** (Jesse's call) — the nav is the two things
  you can join, plus Apply. The source copy wanted the page hidden "until we
  populate with several articles"; it's linked at Geekdom's request, so its
  empty state says what's coming.
- **The public pages read the published SNAPSHOT only**, cached
  (`listPublished`, tag `field-notes`), ISR with a 1-hour backstop; every
  write calls `updateTag` and revalidates /field-notes, every note page, the
  sitemap and llms.txt. Note pages render on demand — a build never touches
  Firestore. An old slug 308s to the current one (`previousSlugs`); an
  unknown one 404s.
- **SEO per note**: `fieldNoteMetadata` (og:type article, the note's own
  card, canonical), BlogPosting JSON-LD with a VideoObject per video, a
  sitemap row and an llms.txt line. The index has a static card in OG_CARDS.
- **The note page is SCROLL-DRIVEN** (`FrameReader mode="scroll"`): the stage
  pins under the navbar (sticky; its section is one window tall plus 0.8 of
  a window per extra frame) and the page's vertical scroll slides the frames
  sideways — wheel, trackpad, space, the scrollbar, a phone's swipe up; a
  sideways swipe maps onto it too. The compact header rides inside the pin.
  It SETTLES on the nearest frame by redirecting Lenis's glide via
  `targetScroll` 140ms after the last input — waiting for scroll events to
  stop instead took ~3s, because Lenis fires them through its whole glide.
  Arrows, ←/→ and the progress segments scroll the page to each frame's
  exact spot. Reduced motion and one-frame notes get the plain stage; so
  does the admin preview. Don't put an `overflow: hidden/clip` ancestor
  above it — that silently breaks `position: sticky`.
- **A Field Note keeps the navbar** (`keepBar` in site-navbar.tsx): every
  other page slides the bar away on scroll down, but the reader pins UNDER
  it, so a hidden bar left a 64px empty band above the note. The side
  arrows step aside while the page scrolls and return 0.4s after it stops;
  a keyboard-focused arrow never hides (`focus-visible`).
- **The reader is a STAGE: one frame at a time** (`FrameReader`), centered,
  sized from the window's HEIGHT less `--chrome` (MacBook Air ≈ 600×750,
  2560×1440 ≈ 990×1230), full-bleed, neighbors 96px off with the arrows
  centered in that gap; off-stage frames are `inert`; ←/→ work page-wide
  unless typing; a segmented progress bar under it. It replaced
  two-and-a-bit frames side by side, where no frame was the subject.
  - **Neighbors dim by ground**: Bone frames to 30% (big type at 45% still
    read and competed), Graphite and photo frames to 45% (35% went flat).
  - **Phone**: 86% wide (`.fn-fw` in globals.css) and TOP-aligned in the
    pin — centered, it left ~115px empty above the title and the frame took
    46% of the screen. Share rides the back link's row there, so the header
    is three lines, not four.
  - **The edges of a note**: "Scroll to read →" ("Swipe up ↑" on a phone)
    by the count until the first move; an **Up next** card after the last
    frame — the next note in index order, wrapping — counted as a stop but
    not as a frame (the progress reads "Up next"); and the pinned title is
    hidden on the cover from sm up, since the cover prints it.
  - **Share** (`ShareNote`, in the pinned header): the phone's share sheet
    or copy-link ("Link copied"), plus a LinkedIn arrow link.
  - **The author close never shows the editor's placeholders**: "Add a
    portrait" and "Name" render only with `FrameView`'s `draft` prop (the
    editor canvas and filmstrip). They leaked to readers until it existed.
- **The shelf is `SideScroller`** (index, "More Field Notes") — several items
  on screen, "Next" disabled at the track's END rather than on the last
  item. Both share `useWheelSideways` (vertical wheel → sideways while the
  track can move; `data-lenis-prevent`).
- **Dev-only symptom, not a code bug:** the card route once returned 500
  "Input buffer contains unsupported image format" (sharp, inside @vercel/og)
  in a dev server that had run through two `npm install`s; a restart fixed
  it and it didn't recur. Restart `next dev` before debugging the card.

- **Draft vs live.** Everything edits the DRAFT; publishing copies it into a
  snapshot (`publishedJson`) that is all the public side will read. Editing
  a live note shows "unpublished changes" and changes nothing public until
  "Publish changes". A changed slug records the old one in `previousSlugs`
  for future redirects.
- **Frames are stored as a JSON string**, not a Firestore array — Tiptap's
  JSON nests arrays in maps in arrays deeper than Firestore allows.
- **Rich text is an allowlist, rebuilt, never HTML.** `cleanDoc` rebuilds
  Tiptap JSON from paragraph/heading/blockquote/caption/lists/hard break and
  bold/italic/link (links: https, mailto, or a site path). The reader renders
  that JSON with its own components; there is no sanitizer because there is
  no HTML. Re-parsed on the way OUT too, so a doc edited in the console can't
  reach a reader unchecked.
- **Brand styles, not fonts** (Jesse's call): Body / Heading / Subhead in
  Rubik, Pull quote in Fraunces italic, Caption in Plex Mono. Bold is Rubik
  500; ITALIC IS FRAUNCES (never italic Rubik); no underline (reads as a
  link), no colors, no sizes. `.fn-rich` in globals.css styles the editor
  and the reader alike.
- **Frame type is in `cqw`** (container units, `.fn-frame`), so a frame is the
  same composition as a filmstrip thumbnail, in the editor and in the reader
  — the editor's "runs past the frame" warning is a real overflow.
- **Uploads go browser → Blob directly** (`@vercel/blob/client` `upload()` +
  /api/admin/field-notes/upload). A server action can't take the files:
  Vercel caps function bodies at 4.5MB. The token route is the gate — staff
  session, path inside one existing note's folder, type and size per kind
  (photos 25MB, video 200MB MP4/WebM). Everything a note owns lives under
  `field-notes/{noteId}/`, so deleting a note is one prefix sweep; publish
  also sweeps files nothing points at (sparing anything under an hour old).
- **Every photo gets the brand grade** (`gradePhoto` → `gradeRaw`), and the
  ORIGINAL is kept so the per-photo B&W switch re-grades from source.
- **Video**: YouTube/Vimeo links behind a click-to-load facade (nothing from
  either loads until play — /studio's rule), or uploaded clips, optionally
  silent-looping.
  **The poster is a photo of whoever is speaking**, uploaded like any photo
  — never YouTube's or Vimeo's thumbnail (designed promo cards, off brand:
  see components/site/video-card; a "use the thumbnail" button was built
  and removed for that reason). The editor labels it "recommended" and says
  why when it's missing. With a poster the play button sits bottom-left, off
  the subject — centered, it covered the speaker's face.
- **Share cards are generated at publish** with `next/og` (lib/field-notes/
  og-card.tsx) and stored on Blob; an uploaded 1200×630 overrides. Satori
  needs STATIC TTFs, so Rubik 400/500 and Plex Mono are committed in
  `assets/fonts/`, and next.config.ts's `outputFileTracingIncludes` ships
  them — a path read isn't traced, and without it every card fails in
  production. The editor previews the exact card from the draft.
- **Publish checklist** (`checklist()`, shared by the editor and the server):
  title, slug (unique — checked server-side), a cover first, ≥2 frames, no
  empty frames, alt text on every photo, a 50–160 character description, an
  author. Publish is refused until it passes.
- **The preview is at `/preview/field-notes/[id]`, outside /portal** so it
  looks like the public page (no admin sidebar) — so it does its own
  `requireAdmin()`, and `/preview` is disallowed in robots.
- **Server code fetches stored URLs only through [blob-fetch.ts](lib/blob-fetch.ts)**
  (`fetchOwnBlob`; GitHub CodeQL flagged two server-side request forgery
  alerts, November 2026 — grading an uploaded photo in media.ts and the
  share card's cover photo in og-card.tsx). It accepts only OUR store's
  exact host (derived from `BLOB_READ_WRITE_TOKEN`'s store id), rebuilds
  the URL from that fixed origin plus the checked path, refuses redirects,
  and caps time and size. `isBlobUrl` (any Blob store) stays the schema
  check for what a note may contain; it is not enough to FETCH with.
- **`cn()` gotcha, found here:** tailwind-merge drops a `leading-*` that comes
  BEFORE a `text-*` size. Put line-height after the size.

## Preview data

**A preview can have its own database, and should.** Every deployment used
to read and write ONE Firestore, so a reviewer publishing a test note on a
branch preview published it everywhere. `FIREBASE_DATABASE_ID` points a
deployment at a separate named database ([lib/firebase/admin.ts](lib/firebase/admin.ts));
set it to `preview` on Vercel's **Preview** environment and previews stop
touching live data. The live site leaves it unset (the default database).

- **Set-up, once:** create a Firestore database named `preview` in the
  `geekdomdotcom` project (Firebase console → Firestore → add database), set
  `FIREBASE_DATABASE_ID=preview` for Preview in Vercel, redeploy, then
  `pnpm preview:seed` ([scripts/seed-preview-data.mjs](scripts/seed-preview-data.mjs)).
- **The seed copies content, never people:** events, portfolio and settings
  (the photo-wall manifest, email copy, member resources). Never members,
  applications or activity — and never `fieldNotes`, because a note's
  files live under its id in the one Blob store every deployment shares:
  deleting a copied note in a preview would delete the live note's photos.
  It only fills EMPTY collections, so running it again changes nothing.
- **Still shared, by design:** Firebase Auth (one sign-in for every
  deployment — adding a member in a preview creates a real login, which has
  no role on the live site without a live `members` record), Vercel Blob,
  and Firebase Storage. Hence:
- **The photo-wall sync refuses to run on preview data** — a sync deletes
  the Blob files its own manifest no longer needs, which on a preview under
  a changed grade would be the live wall's files.
- **Cache keys carry the database** (`dataKey()`): unchanged for the
  default, suffixed for a named one, so a preview's reads can never be
  served from — or into — the live site's cached data.
- **PREVIEWS USE THE `preview` DATABASE; STAGING IS RETIRED** (December 28,
  2026, Jesse — after launch staff were told to use www.geekdom.com for
  everything). Vercel **Preview** has `FIREBASE_DATABASE_ID=preview`, so a
  pull request's preview can't touch a real member, application or request;
  it shows sample content and test members instead. The
  `field-notes-page` staging branch, its branch-only settings and its
  Stripe sandbox webhook are gone (the webhook is disabled). For a while
  before launch previews read the LIVE database so staff could review real
  data — don't bring that back now that members use the portal.
- **Preview also has** `EMAIL_REDIRECT_TO` (every email goes to one test
  inbox), the Stripe SANDBOX keys, and `STRIPE_VIEW_ONLY=1` left from
  staging: billing shows but every change is refused there. Previews sit
  behind Vercel's login. Live keys are on **Production** only.
- **LOCALHOST STILL EDITS THE LIVE DATABASE** (`.env.local` sets no
  `FIREBASE_DATABASE_ID`). Test with `FIREBASE_DATABASE_ID=preview`.
- **The admin shows no "Live data" / "Preview data" banner** — it came off
  at Jesse's request. Remember it yourself: local dev (`.env.local`) edits
  the LIVE database.

## Repo gotchas

- **A save in the portal or admin calls `refresh()`, never `revalidatePath()`
  on a `/portal` page** (December 29, 2026 — Jesse: a one-line staff note
  took 5 to 10 seconds to appear). Every portal page is already read fresh
  on each request; `revalidatePath` there also expired every cached answer
  the page reads, Stripe's included, so each save set off an ~11-second
  billing read. `refresh()` (next/cache, server actions only) re-reads the
  page and leaves cached answers alone. `revalidatePath` is for PUBLIC
  pages (/, /field-notes, /terms…); cached data is cleared by its own tag.
  - **Stripe's answers are cleared only by what changes billing**:
    `MONEY_TAG` (lib/stripe/money.ts) and `LAUNCH_TAG` (the billing half of
    Launch tasks). A new billing action in stripe-actions.ts ends with
    `billingChanged()`. The people half has its own `LAUNCH_PEOPLE_TAG`.
  - **A slow promise shown in a client component goes through
    `useSettled`** ([lib/use-settled.ts](lib/use-settled.ts)), not
    `React.use`: React holds a whole refresh back until every promise on
    screen settles again. The sidebar's launch count and the Members page's
    "On a Coworks plan" view use it.
  - **The member slide-out shows the record `saveMember` returns**, at
    once, until the page's own copy is as new.
- **Hardening from the next-angels review** (December 2026 — Alamo
  Ventures' portal, a sibling app; what it did better, borrowed, and
  nothing more):
  - **Every Stripe create carries an idempotency key**
    ([lib/stripe/idempotency.ts](lib/stripe/idempotency.ts)) — customers,
    subscriptions, the mailbox item, invoices and their lines. The SDK
    already retries dropped connections; this stops the SAME ACTION
    ARRIVING TWICE (two tabs, two staff, a double click). The key is the
    action + its parameters + the record's `updatedAt`, so a deliberate
    retry after an undo or a cancel gets a new key. Stripe replays a
    repeated key's FIRST response, so `liveSubscription()` re-reads a
    replayed subscription and refuses one that has since ended, and a
    one-off invoice is re-read before anything is added or charged. An
    invoice's key is its REVIEW (`InvoicePreview.attempt`): one review,
    one invoice. A new Stripe create gets a key too.
  - **A customer is FOUND before it's made** (`customerForMember` in
    link.ts; checkout's `getOrCreateCustomer`): the same best match by
    email as the welcome flow — most people on Geekdom's account are
    Coworks customers already.
  - **Security headers on every response**
    ([lib/security-headers.ts](lib/security-headers.ts), next.config.ts):
    a CSP, `frame-ancestors 'none'` + X-Frame-Options (nobody frames the
    admin), nosniff, a referrer policy. **A new outside service that runs
    in the browser needs a line there** or it's blocked — the file lists
    what each allows. Expected and harmless: zod's one `Function("")`
    probe shows as "script-src ← eval". Tested in Chrome: public pages,
    the YouTube player, /apply's takeover, the archive wall, the Google
    popup, the admin and its email previews, and saving a card in
    Stripe's form.
  - **CI** ([.github/workflows/](.github/workflows/)): lint, typecheck and
    build on every pull request and push to main (no secrets — a build
    that needs one is a bug), and a gitleaks secret scan, its binary
    pinned by checksum. Actions are pinned to commit SHAs. `pnpm
    typecheck` runs `next typegen` first: on a fresh clone `PageProps`
    and the image types don't exist until Next generates them.
  - **Not borrowed**: next-angels' preview guard (a preview refuses to
    start against production data). Previews are pointed at the `preview`
    database by a Vercel setting instead (see Preview data).

- **Middleware is `proxy.ts` now** (Next 16 renamed it). Creating a
  `middleware.ts` gets you a file that silently never runs. `/portal/*`
  guarding lives in [proxy.ts](proxy.ts) **and** is re-verified in the portal
  and admin layouts, in every page, every admin route handler, and every
  server action — the proxy only checks that a cookie *exists*, never that
  it's valid. Don't treat it as the gate.

  **And never let it redirect on the cookie's presence alone.** It used to
  send the login page inside whenever a cookie existed; with an expired
  or revoked cookie that looped with the layout's redirect forever, and
  "Staff sign in" looked like a page that wouldn't load. `/sign-in` now
  verifies the session itself before skipping the form.

- **Every third-party client is constructed lazily, on purpose.** Firebase
  Admin, the Firebase browser SDK, Stripe, and Resend each **throw at
  construction** when their key is missing or malformed. Next evaluates every
  route module while collecting page data during `next build`, so a
  module-scope client turns a missing env var into a *build* failure on
  machines that were never going to call the service — CI, preview deploys, a
  fresh clone. Hence `getAdminDb()`, `getFirebaseAuth()`, `getStripe()`,
  `getResend()` rather than exported instances. If you add another SDK, follow
  the same shape. Reverting one to a top-level `const` will pass locally (you
  have `.env.local`) and break the deploy.

- **`firebase-admin` is pinned to v12 — don't bump it on its own.** v14 requires
  **Node >= 22**; this repo targets Node 20 (`.nvmrc`, `engines`). In the sibling
  `next-sasw` repo, `^14.1.0` broke production admin login outright (ESM-only
  `jose` → `ERR_REQUIRE_ESM`). Upgrading means moving Node to 22 first: `.nvmrc`,
  `engines`, **and** the Vercel project's Node setting (it's in the dashboard,
  not `vercel.json`). A blanket "update dependencies" pass will break this.

- **Stripe's `current_period_end` is on the subscription ITEM, not the
  subscription.** `subscription.current_period_end` is `undefined` on this API
  version and silently yields an Invalid Date on the member roster. Read it via
  `periodEnd()` in [lib/stripe/server.ts](lib/stripe/server.ts). Do not pass an
  `apiVersion` to the constructor either — stripe-node pins its own, and the
  TypeScript types are generated against exactly that pin.

- **A member is created by the Stripe webhook (Solo, Team), by an approved
  Enterprise application, or by staff — never by a client redirect.**
  `/welcome` is a dumb landing page anyone can visit; it deliberately reads
  and writes nothing. The webhook also records the plan (from checkout
  metadata), stamps the application `paidAt`, and sends the branded welcome.

- **Read the raw body in the webhook.** `await request.text()`, never
  `.json()` — Stripe signs the exact bytes it sent, and re-serializing fails
  every signature check.

- **Firestore rejects `undefined` field values** (it throws rather than skipping
  them), while zod hands you `undefined` for every blank optional field. Run
  writes through `stripUndefined()` in
  [lib/validation/schemas.ts](lib/validation/schemas.ts).

- **Required zod fields need `error` on the base type**, not only a message on
  `.min()`. `.min()` never fires for an absent field, so without it a missing
  value surfaces "Invalid input: expected string, received undefined" to an
  applicant — the forms submit with `noValidate`, so the server is the only
  validator.

- **Preview mode is gated on the DOMAIN, not `VERCEL_ENV`.** The review URL
  `next-geekdom.vercel.app` is a *production* Vercel deployment, so
  `VERCEL_ENV === "production"` is true there — gating on it would switch
  preview mode off at exactly the URL that needs it. [lib/preview.ts](lib/preview.ts)
  checks whether `NEXT_PUBLIC_SITE_URL` resolves to `geekdom.com` instead, so
  the flag disarms itself the moment the real domain is pointed here.

- **Read env vars through [lib/env.ts](lib/env.ts), and pass the VALUE, not the
  name.** `process.env.X ?? fallback` misses a variable that exists but is
  empty — a blank Vercel field, a copied `.env.example` — and the empty string
  reaches code expecting the fallback (`new URL("")` inside `metadataBase` took
  down a whole build this way). The helpers take a value rather than a key
  because Next inlines `NEXT_PUBLIC_*` by matching the literal text
  `process.env.NEXT_PUBLIC_X`; a dynamic `process.env[name]` lookup is invisible
  to that and silently becomes `undefined` in the browser while working on the
  server.

- **Admin API routes check the ROLE, not "signed in".** `getSessionUser()`
  returns members too since they can sign in; use `requireAdminApi()`. The
  CSV export used `getSessionUser()` and let any member download the whole
  roster and every application until it was caught.

- **Every route that calls `isBot()` must be listed in
  [instrumentation-client.ts](instrumentation-client.ts)'s `protect`.**
  Unlisted, the browser never sends BotID's signal and production flags
  every real visitor as a bot. `/api/auth/email-link` shipped unlisted:
  the form said "Check your inbox" and no sign-in link ever left
  production. It can't show up locally — there the check fails open.

- **`checkBotId()` throws when it can't reach its backend** — outside the Vercel
  runtime it reports a missing `x-vercel-oidc-token`. Unhandled that's a 500 on
  every submission, real applicant and bot alike. Call `isBot()` from
  [lib/botid.ts](lib/botid.ts), which fails **open** on an infrastructure error
  and still rejects a positively identified bot; the reasoning is written out
  there.

- **Fifteen years of old URLs are mapped in `LEGACY_REDIRECTS`**
  ([next.config.ts](next.config.ts)), built from the Internet Archive's index
  of geekdom.com: of ~3,900 archived paths, ~3,250 now land on a real
  counterpart and ~600 404 on purpose. The rule: redirect only to a page that
  answers the same question — everything-to-the-homepage is a soft 404.
  Individual blog posts, tag/author/date archives and WordPress internals
  404 until Field Notes exists. Three traps: redirects run BEFORE `public/`
  is served, so a source must never cover a folder there (`/portfolio/:path*`
  once sent every homepage logo to /studio — check `ls public`); a
  `/x/:path*` source also matches `/x` itself, so a live page's legacy
  children use `:path+` or loop; and
  the old subdomains (members., jobs., coworking., forum., events.…) have
  `has: host` rules that do nothing until each host is added to the Vercel
  project with DNS pointed here.

- **robots names the crawlers on purpose.** A bot obeys its own group and
  ignores `*`, so every agent sits in ONE group with the same disallows —
  never give one a group of its own without copying them.

- **pnpm, like `next-sasw`** (December 2026 — Jesse: it should have been
  pnpm from day one; `create-next-app` had been run with npm). The lockfile
  is `pnpm-lock.yaml`, imported from the old `package-lock.json` with
  `pnpm import` so every package stayed at the version already tested, and
  `packageManager` in package.json pins pnpm for everyone and for Vercel.
  Never commit a `package-lock.json` again. Scripts take arguments without
  npm's `--`: `pnpm import:airtable "<CSV>" --commit`.
  [pnpm-workspace.yaml](pnpm-workspace.yaml) lists the install scripts pnpm
  may skip (protobufjs only warns; @firebase/util is Firebase Hosting
  setup). `sharp` needs none — it ships prebuilt binaries.

- **Three dependencies exist for one feature each, and none of them look it.**
  A dependency audit that goes by "is this imported from a page" will conclude
  all three are dead. They aren't:

  | package | pulled in by | reaches |
  |---|---|---|
  | `motion` | [memory-lane.tsx](components/site/memory-lane.tsx) | `/since-2011` only |
  | `sharp` | [gallery-sync.ts](lib/gallery-sync.ts) | the admin server action only |
  | `@vercel/blob` | [gallery-sync.ts](lib/gallery-sync.ts) | the admin server action only |
  | `lenis` | [smooth-scroll.tsx](components/site/smooth-scroll.tsx) | every public page, from the `(site)` layout |

  All four belong in `dependencies`, not `devDependencies` — `sharp` and
  `@vercel/blob` run on the server in production, and `motion` ships to the
  browser on that one route.

  **`gallery-manager.tsx` imports `SyncResult` as `import type`, and that is
  load-bearing.** It is a client component; a value import from
  `gallery-sync.ts` would drag `sharp` — a native binary — at it. Keep it
  type-only, or the admin bundle stops building.

## Design system

The 2026 brand guide (`Geekdom_Brand_Guide_2026.pdf`) is the source. Tokens live
in [app/globals.css](app/globals.css) with the contrast math written out, every
hex taken from the guide.

**Five colors, and Geekdom Red is not one of the working ones.** Bone
(`#F4F1EB`) is the ground, Graphite (`#1B1B1B`) carries text and the dark bands,
Concrete (`#6B6B6B`) is secondary text, Clay (`#C8623D`) is the accent, and
**Geekdom Red (`#CA3625`) is reserved for the logo plus one high-priority CTA** —
today, the Apply button and validation errors, and nothing else. It is named
`geekdom-red` at full length so every use of it shows up in a diff. There is no
gold, no sage and no sky on the public site; the three off-palette hexes that
remain are admin status chips in [badge.tsx](components/ui/badge.tsx), scoped
and documented there.

**Clay cannot carry small text, and this is the one place the guide contradicts
itself.** It lists "eyebrow labels" among Clay's jobs and states two pages
earlier that Clay clears AA "for large text only" — and it is right the second
time: 3.5:1 on bone, 4.3:1 on graphite, never 4.5. So Clay does rules, markers,
borders, focus rings, link underlines and accent type at 24px+. Eyebrow **text**
is Concrete on light and Bone on dark. Where an accent wants to appear beside
something readable, color the rule and leave the words alone — that is what
`LINK` in [section.tsx](components/site/section.tsx) does (graphite text, clay
underline) and it replaced fourteen hand-written `text-rust underline`s.

**Three surfaces, not four.** `Section` takes `bone` / `bone-light` /
`graphite` / `graphite-soft`. Bone Light is *lighter* than Bone, so alternating
bands step up rather than down, and pure white is gone — it is not in the brand.
Two same-tone sections must never end up adjacent; six points of luminance will
not separate them. Use a `border-rule` hairline instead.

### The scales

Type and buttons are **named scales, not per-component decisions**. Before
writing a `text-*`, `font-*`, `tracking-*` or a button-shaped `className`, use
the constant:

- **`HEADING`** in [section.tsx](components/site/section.tsx) — `display` /
  `title` / `heading` / `subhead` / `item`. One rule runs through it: as size
  grows, tracking and leading both tighten. **Weights follow the guide's
  specimen (p. 9): `display`, `title` and `item` are Medium (500); `heading`
  and `subhead` — Section H1 and Sub H2 in the guide — are Regular (400).**
  This used to be "everything is 500", which flattened the hierarchy the guide
  draws. The guide says "Never Bold", and only 400 and 500 are loaded — a
  stray `font-bold` falls back to 500 rather than synthesising a fake weight.
- **`FIGURE`** — numerals only (milestones, the price). `tabular-nums` on every
  tier, because proportional digits make a column of figures wander.
- **`MONO`** — `eyebrow` (0.18em, a kicker standing alone) vs `label` (0.14em,
  a caption attached to something).
- **Buttons**: `Button` (a `<button>`), `ButtonLink` (an in-app route),
  `ButtonAnchor` (external or `mailto:`). **The third one exists because its
  absence caused thirteen hand-rolled `<a className="inline-flex h-13 ...">` to
  accumulate**, several already missing the focus ring or the size's own
  `text-*`. If a button shape is missing, add a variant — don't hand-roll it.

**Buttons are for Apply; everything else is an arrow link.** Geekdom asked
for "Explore Studio" and "Explore the Club" as "just a link with an arrow",
and the pattern now holds on every public page: secondary actions (Maps, the
calendar, Contact, billing) are `LINK_ARROW` / `LINK_ARROW_ON_INK` with
`ArrowRight` (in-app) or `ArrowUpRight` (external). A new outline or ghost
button on a public page is the thing to question.

**Buttons have square corners — no rounding, 90 degrees.** That is Geekdom's
own feedback, and `buttonClass` sets `rounded-none` at the base. Don't pass a
`rounded-*` override, and don't hand-roll a button that skips `buttonClass`.

Passing an override `className` to a button WITHOUT a `variant` leaves
`primary` in place, and if the override carries no background of its own
twMerge finds no conflict to resolve — so `bg-geekdom-red` survives and a
secondary action silently renders as a second primary CTA.

### Type

**Rubik** for everything you read, **IBM Plex Mono** for everything you scan,
**Fraunces italic** for the handful of editorial moments.

Rubik is loaded at **400 and 500 only** — the scale needs exactly two values,
and pinning them is what makes "Never Bold" enforceable rather than advisory.
It is the **variable font**, not two static cuts (Rubik ships no static files);
`next/font` declares the same 300–900 file twice, once per weight, and the
browser pins the `wght` axis per rule. **Its default instance is Light**, so
measuring the woff2 in `.next/static/media` as-is under-reports real 500 type
by ~4% — instantiate the axis at 500 first, or a headline that needs four
lines will look like it fits in three. It replaced Geist Sans, which
made the website the only Geekdom surface not in the brand's type. **Never use
italic Rubik**; the guide sends italics to Fraunces.

Mono is scoped to eyebrows, stat labels, dates, and micro-copy — it is not a
body face and not a heading face. `<Eyebrow>` already applies it; prefer that
component over hand-rolling `font-mono text-xs uppercase tracking-[0.18em]`.
It is IBM Plex Mono, Regular only — the face the guide names. Geist Mono stood
in for a while on the grounds that the two are interchangeable at 12px; they
are close, not identical, and the guide is specific.

Keep prose inside the guide's 65–75 characters a line: 16px body wants a
narrower column than 18px (the legal pages cap at 34rem for that reason), and
Rubik prose doesn't go below 13px — only tracked mono holds 12.

**Fraunces is declared on [editorial.tsx](components/site/editorial.tsx), never
on the root layout** — next/font preloads a face for every route whose layout
declares it, so a third family at the root would sit on the critical path of
every page. It is italic-400 only, and it goes on taglines, pull quotes and
member quotes. Not headings, not body, not UI. `<Editorial>` and `<PullQuote>`
are the entry points. Geist Pixel is still not loaded, for the same reason.

The logo is unaffected by any of this — its letterforms are outlined paths in
the SVG. Columns of figures get `tabular-nums`.

**The marks may appear only in Geekdom Red, Graphite or Bone, flat.** The guide
bans gradients and effects on them, and the WebGL shader that flowed color
through the crown, the G-mark and the wordmark is gone from the site —
`CrownShader`, `InkField` and `ShaderCanvas` were deleted, not parked. Draw a
mark with its mask class (`.crown-mask`, `.g-mark-mask`, `.geekdom-mask` in
globals.css) and a single token background; that also keeps the second red
(#AA2D29) in the supplied SVGs off the page. Don't reintroduce a shader, a
gradient, or a crown used as decoration.

**The press brand kit is generated, not hand-made.** `pnpm brand:kit`
([scripts/brand-kit.mjs](scripts/brand-kit.mjs)) writes the wordmark, G mark
and crown in Red, Graphite and Bone (SVG + PNG) and a ZIP to
`public/brand/kit/`, from the flattened `*-mask.svg` outlines — /media shows
and serves those files. The two-tone originals Geekdom supplied (Red plus a
#AA2D29 shade) are not in the kit: the guide allows the marks "only in
Geekdom Red, Graphite, or Bone". If Geekdom sends official single-color
files, they replace these. Don't edit the kit by hand; re-run the script.

**LaunchSA is a separate brand.** Geekdom operates it for the City of San
Antonio. Never put its mark in a Geekdom lockup or logo wall — it was in the
partner marquee and was removed. Refer to it by name, as a separate program:
the footer's "Related" column is the pattern.

## Voice

**US English. The audience is San Antonio.**

This has been corrected four separate times in this repo — `programme`,
`behavioural`, `honoured`, `modelling`, `colour`, `centred`, `recognisable`,
`cheque` — and each time it reached copy a visitor reads, once as far as the
terms of membership (`licence`, `behaviour`). Assume any new prose needs a pass
before it ships, and sweep on STEMS rather than whole words: the first attempts
caught `honour` but not `honoured`, `apologise` but not `apologises`.

Two proper nouns are exceptions and must survive the sweep:

- **Weston Centre** — Geekdom's first home. That is the building's real name.
- **Event Center** — Geekdom spells its own venue the American way; an
  earlier FAQ said "Centre" and that was the error.


Short declaratives. Active verbs. Parallel structure. No jargon, no
coworking-marketing filler ("vibrant ecosystem", "state-of-the-art amenities").

The positioning line is **"Geekdom is San Antonio's club for serious founders
and builders."** Geekdom is not a coworking space, not an accelerator, and not
a generic community organization — the guide names all three explicitly.

Three sources hold the register:

- **`MISSION` / `PROMISE` in [lib/site.ts](lib/site.ts)** — the forward-facing
  claim. *"Find your thinking partner."* / *"Hard problems don't get solved
  alone."*
- **`TAGLINE_LINE`** — the guide's stated tagline, *"The best things get built
  because someone sat down next to the right person in the right room."* It
  sits under the homepage hero, in Fraunces. `TAGLINE` is the shorter operating
  line from the letter and carries the footer and the close; both are real and
  they are not interchangeable.
- **The members letter** on
  [/whats-changing](<app/(site)/whats-changing/page.tsx>) — the backward-facing
  one. *"The desk was never the point."* / *"The space changes. The people in it
  don't."* Reproduced in full and **not** to be edited, summarized, or
  "punched up"; it's a real letter that really went out.

**The one line that must survive every rewrite:** the thinking partner is a
**person**, in a room, on the third floor. Not a tool, not a platform, not
software. The register is borrowed from good product writing on purpose, but the
subject is a physical space full of people — if a rewrite ever makes the
homepage sound like it could be describing an app, it has gone wrong.

**"The bar isn't impressiveness. It's generosity."** Use this line, or its
logic, anywhere the tone risks turning gate-keepy. It reframes selectivity as
culture rather than prestige, and it is the guide's own prescribed fix.

Price is `MEMBERSHIP_PRICE_CENTS` in [lib/membership.ts](lib/membership.ts)
($100/mo) and is rendered through `priceLabel()`. Never type a dollar figure
into copy — it will drift from Stripe silently.
