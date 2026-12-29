# Geekdom

The application behind **geekdom.com**: Geekdom's public site, the **member
portal** for the Club, and the **admin portal** the Geekdom team runs the
Club from.

> **Geekdom is San Antonio's club for serious founders and builders.**

Geekdom runs two things you can join — **the Club** (an application-based
members' club on the third floor of the Rand Building) and **the Studio** (a
venture layer that backs a few founders a year, by invitation) — and it
convenes San Antonio's startup community beyond them. The one rule for every
word on the site: the thinking partner is a **person**, in a room. Not a tool.

**Read [AGENTS.md](AGENTS.md) before changing anything.** It holds the
decisions, the brand rules, and the reasons behind them; this file is the
front door.

---

## The three areas

### Public site — `app/(site)`

| Route | What it is |
| --- | --- |
| `/` | What Geekdom is in 2026: the claim, the Club and the Studio side by side, this month's events, the origin, the portfolio, one ask |
| `/club` | The Club's story, what's included, the three plans, and "Host an event" for companies |
| `/studio` | The Studio — no open application; "Contact us" for corporate partners |
| `/apply` | The application, one question at a time |
| `/about`, `/contact`, `/media` | Who Geekdom is, how to find the floor, the press kit |
| `/field-notes` | The blog — carousels of frames, written in the admin |
| `/terms`, `/privacy` | The Terms of Membership (edited in the admin) and the privacy policy |
| `/since-2011` | The throwback photo wall — an easter egg, out of the nav and sitemap |
| `/unsubscribe` | The link in emails the team writes to members |

The words on the main pages are edited in the admin (Site content → Site
copy). About 3,250 coworking-era URLs redirect to their counterparts
(`LEGACY_REDIRECTS` in [next.config.ts](next.config.ts)).

### Member portal — `app/portal`

Members sign in at **`/sign-in`** with an email link — no passwords.

- **Welcome** — five short steps the first time: photo and headline, about
  them and what to ask them about, the directory and the Terms, their
  membership (a card if Geekdom has none; nothing is charged), and "You're
  in". Required, and it resumes where they stopped.
- **Dashboard**, **Directory** (find the person who knows the thing; ask for
  an intro), **Book a room**, **FAQ & resources**, and **Profile** (their
  directory profile, billing, and their team if they run one).

### Admin portal — `app/portal/admin`

For Geekdom staff — the same sign-in, by email link or Google. Three roles:
**Staff** do the daily work; **Management** makes the calls that admit
people, move money, or speak for Geekdom; the **Developer** keeps the keys.

- **Overview** — what needs attention, the numbers, the move from Coworks.
- **Reviews** — what Apply brings in: Club applications (research, then the
  team's decision) and Team & Enterprise (companies, worked as leads).
- **Requests** — Event requests and Studio partners, from the Club and Studio
  pages.
- **Members** — the roster with each member's billing, portal and history;
  Teams; Invitations; Rooms; Member resources.
- **Site content** — Site copy, Terms, Events, Field Notes, Portfolio, Photo
  archive.
- **Settings** — Admin access, Tags & perks, Emails (every automatic email,
  editable, and emails to members), the Activity log. **Search** from
  anywhere with `/`.

## How membership works

1. **Apply** at `/apply` → saved, a "we have it" email to the applicant, a
   notice to the team.
2. **Research** — staff look the applicant up and write a recommendation.
3. **The team decides** in its meeting; Management records Approve or
   Decline, and the email goes out on its own.
4. **Approved Solo or Team** applicants get a Stripe payment link; the
   **Stripe webhook** — never a redirect — makes them a member when it's
   paid. Enterprise accounts are members at approval.
5. They sign in and go through the welcome flow.

**Plans** live in `PLANS` in [lib/membership.ts](lib/membership.ts): Solo
$100/month, Team $500/month for up to 10 people, Enterprise priced per
account; a mailbox is $50/month from January 1, 2027. Figures are rendered
from there — never typed into copy.

**Billing** is Stripe, card only, shown inside the portal (members never see
Stripe's pages). Management handles the rest from a member's Billing box:
start Club billing, **move a Club plan Coworks set up** onto the site's own
billing, mailboxes, one-off invoices, canceling. Geekdom's Stripe account
still bills Coworks' plans during the move; the site acts only on the Club's.

**Email** is Resend, in Geekdom's brand. Every email sent is logged per
person (shown in their admin history), and Resend's webhook records whether
it arrived.

## Stack

- **Next.js 16** (App Router; middleware is `proxy.ts`) · **React 19** ·
  **TypeScript** · **Tailwind CSS v4**
- **Rubik**, **IBM Plex Mono** and **Fraunces** (italic, editorial moments
  only), self-hosted with `next/font`
- **Firebase** (`geekdomdotcom`) — Auth for sign-in; Firestore through the
  **Admin SDK only** (pinned to v12 — see AGENTS.md); Storage for archive
  originals
- **Stripe** · **Resend** · **Vercel Blob** (photos, logos, uploads) ·
  **Vercel BotID** on the public forms
- **pnpm** (pinned in `packageManager`) · Node **≥ 20.19** (`.nvmrc`)

## Getting started

```bash
nvm use
pnpm install
cp .env.example .env.local   # then fill it in
pnpm dev                     # http://localhost:3000
```

> **Local development uses the LIVE database** unless `FIREBASE_DATABASE_ID`
> is set — and real email unless `EMAIL_REDIRECT_TO` is. Set
> `EMAIL_REDIRECT_TO=delivered@resend.dev` before trying anything that sends
> email. Local Stripe keys should be the sandbox's.

| Command | What it does |
| --- | --- |
| `pnpm dev` / `pnpm build` / `pnpm start` | Develop, build, serve the build |
| `pnpm lint` | ESLint (`pnpm exec tsc --noEmit` for types) |
| `pnpm import:airtable "<CSV>"` | Import Geekdom's Airtable export — a dry run that lists every change; add `--commit` to write |
| `pnpm photos:grade` | Apply the brand's photo grade from `photos/originals/` to `public/photos/` |
| `pnpm og` | Regenerate the share cards |
| `pnpm brand:kit` | Regenerate the press brand kit in `public/brand/kit/` |
| `pnpm preview:seed` | Fill an empty preview database with content (never people) |

## Environment

Every key is listed, with what it does, in [.env.example](.env.example). Set
the same keys on Vercel. A missing key degrades rather than crashes — every
SDK client is built lazily, so `next build` needs no secrets.

| Where | Production (geekdom.com) | Preview (each pull request) |
| --- | --- | --- |
| Database | the default Firestore database | the separate `preview` database (`FIREBASE_DATABASE_ID=preview`): sample content, no real people |
| Email | real | `EMAIL_REDIRECT_TO` sends everything to one test inbox |
| Stripe | Geekdom's live account | the sandbox, with `STRIPE_VIEW_ONLY=1` (billing shows, changes are refused) |

**Webhooks**

- **Stripe** → `/api/stripe/webhook`, events `checkout.session.completed`,
  `customer.subscription.updated`, `.deleted`, `.paused`, `.resumed`,
  `invoice.paid`, `invoice.payment_failed`; secret `STRIPE_WEBHOOK_SECRET`.
  Locally: `stripe listen --forward-to localhost:3000/api/stripe/webhook`.
- **Resend** → `/api/resend/webhook`, events `email.delivered`,
  `.delivery_delayed`, `.bounced`, `.complained`, `.failed`; secret
  `RESEND_WEBHOOK_SECRET`.

**Daily jobs** ([vercel.json](vercel.json), production only, sent
`CRON_SECRET`): room reminders the morning of a booking, complimentary
memberships ending within 30 days, and approved applicants who haven't paid
after a week.

**BotID** protects `/api/apply`, `/api/inquiries` and `/api/auth/email-link`.
Each must be listed in [instrumentation-client.ts](instrumentation-client.ts)
as well as call `isBot()` — a route in only one place looks protected and
isn't. It only enforces on Vercel.

**Firestore and Storage rules** are deny-all to the browser
([firestore.rules](firestore.rules), [storage.rules](storage.rules)); all
data goes through the Admin SDK on the server.
`pnpm dlx firebase-tools deploy --only firestore:rules,storage` deploys them.

## Project structure

```
app/
  (site)/              public site
  portal/              member portal
  portal/admin/        admin portal
  sign-in/             one sign-in for members and staff
  api/                 apply, inquiries, auth, Stripe + Resend webhooks, cron jobs, unsubscribe
components/            ui, site, portal, admin, forms, auth
lib/
  auth/                roles, sessions, admin access
  admin/               the admin's server actions and queries
  email/               templates (editable wording), sending, the send log, member emails
  stripe/              billing, linking, the money summary, extras (mailbox, invoices)
  rooms/  content/  field-notes/  portal/
  membership.ts        the plans
  site.ts              Geekdom's facts, in one place
scripts/               Airtable import, photo grade, share cards, brand kit, preview seed
proxy.ts               the /portal/* fast-path guard (every page re-checks)
AGENTS.md              decisions, rules and gotchas — read first
```
