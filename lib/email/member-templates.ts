/**
 * MEMBER EMAILS — the account and billing mail a Geekdom member receives,
 * in the site's brand (the older templates in ./templates.ts predate it:
 * white card, rounded corners, a red button).
 *
 * The brand, as far as email allows:
 *   · Bone ground, a Bone Light card, a Graphite hairline. Square corners.
 *   · The real wordmark (a PNG — email can't use the SVG mask) in Geekdom Red,
 *     the one place Red appears. Buttons are GRAPHITE: Red is reserved for
 *     the logo and Apply, on the site and here.
 *   · Rubik where the client loads it (Apple Mail, iOS); Helvetica/Arial
 *     everywhere else. IBM Plex Mono labels fall back to Menlo/Consolas.
 *   · Inline styles and tables only — email clients strip <style> and break
 *     on flexbox.
 *
 * PURE (no server-only imports): the same functions render previews.
 *
 * Voice: short declaratives, one idea per paragraph, no "we're thrilled".
 * Billing mail says what happened, what it means, and the one thing to do.
 */

import { SITE_URL, CONTACT_EMAIL, LOCATION, LUMA_CALENDAR_URL } from "@/lib/site";
import { escapeHtml } from "@/lib/email/templates";

const BONE = "#F4F1EB";
const BONE_LIGHT = "#FAF8F3";
const GRAPHITE = "#1B1B1B";
const CONCRETE = "#6B6B6B";
const CLAY = "#C8623D";
const RULE = "#DDD6CA";

const SANS = "Rubik, Helvetica, Arial, sans-serif";
const MONO = "'IBM Plex Mono', Menlo, Consolas, monospace";

/**
 * Where links and the logo point. A local SITE_URL (localhost) can't be
 * opened from someone's inbox, so it falls back to the public review URL.
 */
export const EMAIL_ORIGIN = /localhost|127\.0\.0\.1/.test(SITE_URL)
  ? "https://next-geekdom.vercel.app"
  : SITE_URL.replace(/\/$/, "");

export const url = (path: string) => `${EMAIL_ORIGIN}${path}`;

/*
  THE EMAIL LOGO LIVES ON VERCEL BLOB, a public file host (Jesse, November
  2026). It came from the sending copy's own address, and every one of them
  refused it: the review and staging URLs sit behind Vercel's login (403),
  and even geekdom.com answers an automated fetch — the kind an email
  service makes for images — with Vercel's bot challenge (403), so the logo
  arrived broken. Blob serves it to anyone (tested as Gmail's image proxy:
  200). It's a copy of public/brand/kit/geekdom-wordmark-red.png at a fixed
  path; to change it, upload the new file to the same path
  ("email/geekdom-wordmark-red.png", no random suffix).
*/
const EMAIL_LOGO = "https://mpyhf2bgba9n6thk.public.blob.vercel-storage.com/email/geekdom-wordmark-red.png";

export interface Email {
  subject: string;
  /** The inbox preview line. */
  preheader: string;
  html: string;
  /** Plain-text alternative — some clients and every spam filter read it. */
  text: string;
  /**
   * THE EMAIL'S EDITABLE WORDS (Settings → Emails, December 2026). Present on
   * every automated email built with `editable()`: its catalog key, the
   * fields with their shipped wording, and `apply`, which renders the same
   * email for the same person with staff's edits. `sendSafely` applies the
   * saved edits at send time, so no call site has to know they exist.
   */
  edit?: EmailEdit;
}

export interface EmailEdit {
  key: string;
  /** Field → the wording it shipped with. */
  defaults: Record<string, string>;
  /** Field → what staff see it called. */
  labels: Record<string, string>;
  /** Fields that can't be left blank. Every other field, left blank, drops out of the email. */
  required: string[];
  /** The merge fields this email offers, as staff type them: "first name" → {first name}. */
  tokens: string[];
  apply: (edits: Record<string, string> | undefined) => Email;
}

// ─── Building blocks (exported: the application emails share them) ─────────

function layout(preheader: string, body: string, footerExtra = ""): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<link href="https://fonts.googleapis.com/css2?family=Rubik:wght@400;500&family=IBM+Plex+Mono&display=swap" rel="stylesheet">
</head>
<body style="margin:0;padding:0;background:${BONE};">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${BONE};">${escapeHtml(preheader)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${BONE};padding:40px 16px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;">
        <tr><td style="padding:0 0 24px;">
          <a href="${url("/portal")}" style="text-decoration:none;">
            <img src="${EMAIL_LOGO}" width="120" height="45" alt="Geekdom" style="display:block;border:0;width:120px;height:auto;">
          </a>
        </td></tr>
        <tr><td style="background:${BONE_LIGHT};border:1px solid ${RULE};padding:36px 32px;font-family:${SANS};color:${GRAPHITE};font-size:16px;line-height:1.6;">
          ${body}
        </td></tr>
        <tr><td style="padding:24px 4px 0;font-family:${SANS};font-size:13px;line-height:1.7;color:${CONCRETE};">
          ${LOCATION.building}, ${LOCATION.floorShort} · ${LOCATION.street}, ${LOCATION.city}, ${LOCATION.state} ${LOCATION.zip}<br>
          Questions? <a href="mailto:${CONTACT_EMAIL}" style="color:${GRAPHITE};text-decoration:underline;text-decoration-color:${CLAY};">${CONTACT_EMAIL}</a>${footerExtra}
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

/**
 * A MEMBER EMAIL STAFF WRITE THEMSELVES (Settings → Emails → New email):
 * the same shell — wordmark, Bone card, footer — with their body, and an
 * unsubscribe line under the footer. `blankLetter` is the other look.
 */
export function brandedLetter(preheader: string, body: string, unsubscribe: string | null): string {
  return layout(preheader, body, unsubscribe ? `<br><a href="${unsubscribe}" style="color:${CONCRETE};">Unsubscribe from Club announcements</a>` : "");
}

/**
 * THE PLAIN LOOK: no wordmark, no card — a letter, as if typed in a mail
 * app. Still the brand's type and colors where the client allows, and the
 * same unsubscribe line.
 */
export function blankLetter(preheader: string, body: string, unsubscribe: string | null): string {
  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"></head>
<body style="margin:0;padding:0;background:#ffffff;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(preheader)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:24px 16px;">
    <tr><td>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;">
        <tr><td style="font-family:${SANS};color:${GRAPHITE};font-size:16px;line-height:1.6;">
          ${body}
        </td></tr>
        ${
          unsubscribe
            ? `<tr><td style="padding:28px 0 0;font-family:${SANS};font-size:12px;line-height:1.6;color:${CONCRETE};">
          Geekdom · ${LOCATION.street}, ${LOCATION.city}, ${LOCATION.state} ${LOCATION.zip} · <a href="${unsubscribe}" style="color:${CONCRETE};">Unsubscribe from Club announcements</a>
        </td></tr>`
            : ""
        }
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

export function eyebrow(text: string): string {
  if (!text) return "";
  return `<p style="margin:0 0 14px;font-family:${MONO};font-size:11px;letter-spacing:0.18em;text-transform:uppercase;color:${CONCRETE};">${text}</p>`;
}

export function h1(text: string): string {
  if (!text) return "";
  return `<h1 style="margin:0 0 20px;font-family:${SANS};font-size:28px;line-height:1.2;font-weight:500;letter-spacing:-0.02em;color:${GRAPHITE};">${text}</h1>`;
}

export function h2(text: string): string {
  if (!text) return "";
  return `<h2 style="margin:24px 0 12px;font-family:${SANS};font-size:20px;line-height:1.3;font-weight:500;letter-spacing:-0.01em;color:${GRAPHITE};">${text}</h2>`;
}

export function p(text: string): string {
  if (!text) return "";
  return `<p style="margin:0 0 16px;font-family:${SANS};font-size:16px;line-height:1.6;color:${GRAPHITE};">${text}</p>`;
}

export function muted(text: string): string {
  if (!text) return "";
  return `<p style="margin:0 0 16px;font-family:${SANS};font-size:14px;line-height:1.6;color:${CONCRETE};">${text}</p>`;
}

/** A square Graphite button — table-wrapped so Outlook keeps the padding. */
export function button(href: string, label: string): string {
  if (!label) return "";
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:28px 0 8px;">
    <tr><td style="background:${GRAPHITE};">
      <a href="${href}" style="display:inline-block;padding:14px 26px;font-family:${SANS};font-size:16px;font-weight:500;color:${BONE};text-decoration:none;">${label}</a>
    </td></tr>
  </table>`;
}

/** A link inside a sentence: Graphite text, Clay underline (the site's LINK). */
export function link(href: string, label: string): string {
  return `<a href="${href}" style="color:${GRAPHITE};text-decoration:underline;text-decoration-color:${CLAY};">${label}</a>`;
}

/** A key/value block — receipts, end dates. */
export function details(rows: [string, string][]): string {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 20px;border-top:1px solid ${RULE};">
    ${rows
      .map(
        ([k, v]) => `<tr>
      <td style="padding:11px 0;border-bottom:1px solid ${RULE};font-family:${MONO};font-size:11px;letter-spacing:0.14em;text-transform:uppercase;color:${CONCRETE};">${k}</td>
      <td align="right" style="padding:11px 0;border-bottom:1px solid ${RULE};font-family:${SANS};font-size:15px;color:${GRAPHITE};">${escapeHtml(v)}</td>
    </tr>`,
      )
      .join("")}
  </table>`;
}

export function rule(): string {
  return `<div style="margin:28px 0 20px;border-top:1px solid ${RULE};"></div>`;
}

export function first(name: string): string {
  return escapeHtml(firstName(name));
}

export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] || "there";
}

/**
 * THE PLAIN-TEXT VERSION, from the HTML body — so an edited email's text
 * can never disagree with what it says. Links read "label (address)", a
 * button "label: address", a details row "Label: value".
 */
export function htmlToText(body: string): string {
  return body
    .replace(/<table role="presentation" cellpadding="0" cellspacing="0" style="margin:28px[^>]*>[\s\S]*?<a href="([^"]*)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?<\/table>/g, "\n$2: $1\n")
    .replace(/<tr>\s*<td[^>]*>([\s\S]*?)<\/td>\s*<td[^>]*>([\s\S]*?)<\/td>\s*<\/tr>/g, "$1: $2\n")
    .replace(/<a href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g, (_, href: string, label: string) => {
      const l = label.replace(/<[^>]+>/g, "");
      return l === href || href.startsWith("mailto:") ? l : `${l} (${href})`;
    })
    .replace(/<br\s*\/?>/g, "\n")
    .replace(/<li[^>]*>/g, "· ")
    .replace(/<\/(p|h1|h2|h3|li|div)>/g, "\n\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&ldquo;|&rdquo;|&quot;/g, '"')
    .replace(/&rsquo;/g, "’")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/^[ \t]+/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function email(subject: string, preheader: string, body: string, text?: string): Email {
  return {
    subject,
    preheader,
    html: layout(preheader, body),
    text: `${text ?? htmlToText(body)}\n\n—\nGeekdom · ${LOCATION.street}, ${LOCATION.city}\n${CONTACT_EMAIL}`,
  };
}

// ─── Editable emails ────────────────────────────────────────────────────────

/** A merge field's value: plain text (escaped into the HTML), or a link with its own HTML. */
export type Token = string | { html: string; text: string };

const FIELD_LABELS: Record<string, string> = {
  subject: "Subject",
  preheader: "Inbox preview line",
  eyebrow: "Label above the heading",
  heading: "Heading",
  intro: "First paragraph",
  body: "Paragraph",
  body2: "Second paragraph",
  body3: "Third paragraph",
  button: "Button",
  note: "Small print",
};

const human = (key: string) => FIELD_LABELS[key] ?? key.replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase()).toLowerCase().replace(/^./, (c) => c.toUpperCase());

/** `{first name}` → the token. Unknown names stay as typed (saving refuses them). */
function fill(text: string, tokens: Record<string, Token>, html: boolean): string {
  const parts = text.split(/(\{[^{}]{1,40}\})/g);
  return parts
    .map((part) => {
      const m = /^\{([^{}]+)\}$/.exec(part);
      const t = m ? tokens[m[1].trim().toLowerCase()] : undefined;
      if (t === undefined) return html ? escapeHtml(part).replace(/\n/g, "<br>") : part;
      if (typeof t === "string") return html ? escapeHtml(t) : t;
      return html ? t.html : t.text;
    })
    .join("");
}

/** The merge fields typed in a piece of text. */
export function tokensIn(text: string): string[] {
  return [...text.matchAll(/\{([^{}]{1,40})\}/g)].map((m) => m[1].trim().toLowerCase());
}

/**
 * AN EDITABLE AUTOMATED EMAIL. Its words are named FIELDS with the wording
 * it shipped with; merge fields in {braces} fill in the person's details.
 * `render` gets the fields ready for HTML (staff text escaped, merge fields
 * filled) and lays them out — the facts (amounts, links, the receipt table)
 * stay in code, so an edit can change what an email says, never what it
 * links to or charges. `subject` and `preheader` are always fields.
 */
export function editable<V>(
  key: string,
  spec: {
    fields: Record<string, string>;
    labels?: Record<string, string>;
    tokens?: (v: V) => Record<string, Token>;
  },
  render: (t: Record<string, string>, v: V) => string,
): (v: V) => Email {
  const labels = Object.fromEntries(Object.keys(spec.fields).map((k) => [k, spec.labels?.[k] ?? human(k)]));
  const required = Object.keys(spec.fields).filter((k) => k === "subject" || k === "preheader" || k === "heading" || k.startsWith("button"));
  const build = (v: V, edits?: Record<string, string>): Email => {
    const tokens = spec.tokens ? spec.tokens(v) : {};
    const raw: Record<string, string> = { ...spec.fields };
    for (const [k, val] of Object.entries(edits ?? {})) {
      if (k in raw && typeof val === "string" && (val.trim() || !required.includes(k))) raw[k] = val.trim();
    }
    const html = Object.fromEntries(Object.entries(raw).map(([k, val]) => [k, fill(val, tokens, true)]));
    const mail = email(fill(raw.subject, tokens, false), fill(raw.preheader, tokens, false), render(html, v));
    mail.edit = { key, defaults: spec.fields, labels, required, tokens: Object.keys(tokens), apply: (e) => build(v, e) };
    return mail;
  };
  return (v: V) => build(v);
}

const NAME = (v: { name: string }) => ({ "first name": firstName(v.name) });
const calendar = (label = "the calendar"): Token => ({ html: link(LUMA_CALENDAR_URL, label), text: `${label} (${LUMA_CALENDAR_URL})` });

// ─── Access ─────────────────────────────────────────────────────────────────

/** Every sign-in. Replaces Firebase's default sender. */
export const signInLinkEmail = editable<{ link: string }>(
  "sign-in-link",
  {
    fields: {
      subject: "Your Geekdom sign-in link",
      preheader: "Open it on this device to sign in. It works once, for about an hour.",
      eyebrow: "Member portal",
      heading: "Here's your sign-in link.",
      intro: "Open it on the device where you asked for it, and you're in.",
      button: "Sign in to Geekdom",
      note: "It works once, for about an hour. Didn't ask for it? Ignore this email — nothing changes on your account.",
    },
  },
  (t, v) => eyebrow(t.eyebrow) + h1(t.heading) + p(t.intro) + button(v.link, t.button) + muted(t.note),
);

/**
 * THE LAUNCH INVITATION — sent in waves from /portal/admin/members/invitations to
 * members who already have a login (the import made it). Says the portal is
 * open, how to get in (no password), and — because the directory is
 * opt-out — that they're listed and where to change it.
 */
export const portalInviteEmail = editable<{ name: string }>(
  "portal-invite",
  {
    fields: {
      subject: "Your Geekdom member portal is open",
      preheader: "The directory, this month's events and your membership — in one place. Sign in with this email, no password.",
      eyebrow: "Geekdom Club · Member portal",
      heading: "{first name}, your member portal is open.",
      intro: "Geekdom has a new home for members: who's in the room, what's on this month, and your profile and membership — in one place.",
      body2: "There's no password to set up. Sign in with this email address and we'll send you a link.",
      body3: "Your first visit takes about five minutes. Have a photo of yourself and your card handy. You'll finish your directory profile, agree to the Terms of Membership, and confirm the card for your membership, or add one if we don't have it.",
      body4: "Nothing is charged when you set up.",
      button: "Sign in to the member portal",
      note: "You're listed in the member directory, with what you told us when you applied. You can change your profile — or hide yourself — any time at Profile.",
    },
    tokens: NAME,
  },
  (t) => eyebrow(t.eyebrow) + h1(t.heading) + p(t.intro) + p(t.body2) + p(t.body3) + p(t.body4) + button(url("/sign-in"), t.button) + (t.note ? rule() + muted(t.note) : ""),
);

/**
 * THE TERMS, ASKED AGAIN — sent from a member's slide-out when they've used
 * the portal but haven't agreed to the CURRENT Terms of Membership. They
 * agree in the portal, which records it — this only tells them, and links.
 * Two versions: the terms CHANGED, or they've never agreed.
 */
const termsLink: Token = { html: link(url("/terms"), "Terms of Membership"), text: `Terms of Membership (${url("/terms")})` };
const termsBody = (t: Record<string, string>) =>
  eyebrow(t.eyebrow) + h1(t.heading) + p(t.intro) + p(t.body2) + button(url("/sign-in"), t.button) + (t.note ? rule() + muted(t.note) : "");

const termsChangedEmail = editable<{ name: string }>(
  "terms-reminder",
  {
    fields: {
      subject: "Geekdom's Terms of Membership have changed",
      preheader: "Read them, then agree the next time you open the member portal.",
      eyebrow: "Geekdom Club · Membership",
      heading: "{first name}, our Terms of Membership have changed.",
      intro: "We've updated the Terms of Membership. The next time you open the member portal, we'll ask you to agree to the new version before you continue.",
      body2: "You can read them now: {terms link}.",
      button: "Sign in to the member portal",
      note: "Questions about the terms? Reply to this email and the Club team will answer.",
    },
    tokens: (v) => ({ ...NAME(v), "terms link": termsLink }),
  },
  termsBody,
);

const termsFirstEmail = editable<{ name: string }>(
  "terms-reminder-first",
  {
    fields: {
      subject: "Geekdom's Terms of Membership",
      preheader: "Read them, then agree the next time you open the member portal.",
      eyebrow: "Geekdom Club · Membership",
      heading: "{first name}, one step before the member portal.",
      intro: "The next time you open the member portal, we'll ask you to agree to the Terms of Membership before you continue.",
      body2: "You can read them now: {terms link}.",
      button: "Sign in to the member portal",
      note: "Questions about the terms? Reply to this email and the Club team will answer.",
    },
    tokens: (v) => ({ ...NAME(v), "terms link": termsLink }),
  },
  termsBody,
);

export function termsReminderEmail(v: { name: string; updated: boolean }): Email {
  return v.updated ? termsChangedEmail(v) : termsFirstEmail(v);
}

/** Added to someone's Team or Enterprise membership. */
export const teamInviteEmail = editable<{ name: string; ownerName: string; company: string }>(
  "team-invite",
  {
    fields: {
      subject: "You're on {team}'s Geekdom membership",
      preheader: "You have your own member login — the clubhouse, the directory and this month's events.",
      eyebrow: "Geekdom Club · Team",
      heading: "{first name}, you're a Geekdom member.",
      intro: "{owner} added you to {team}'s membership. You have your own login: the clubhouse on the third floor, the member directory and this month's events.",
      body2: "No password to set up. Sign in with this email address and we'll send you a link.",
      button: "Sign in to the member portal",
      note: "First thing to do: fill in your directory profile, so members know what to ask you about.",
    },
    tokens: (v) => ({ ...NAME(v), owner: v.ownerName, team: v.company || `${v.ownerName}'s team` }),
  },
  (t) => eyebrow(t.eyebrow) + h1(t.heading) + p(t.intro) + p(t.body2) + button(url("/sign-in"), t.button) + (t.note ? rule() + muted(t.note) : ""),
);

/** Taken off a team: their access through it has ended. */
export const teamRemovedEmail = editable<{ name: string; company: string }>(
  "team-removed",
  {
    fields: {
      subject: "Your Geekdom access has changed",
      preheader: "Your membership through {team} has ended.",
      eyebrow: "Geekdom Club · Team",
      heading: "{first name}, your team access has ended.",
      intro: "You've been taken off {team}'s Geekdom membership, so your member login no longer opens the portal.",
      body2: "Want your own membership? {apply link} — or write to us if this looks like a mistake.",
    },
    tokens: (v) => ({ ...NAME(v), team: v.company || "your team", "apply link": { html: link(url("/apply"), "Apply here"), text: `Apply here (${url("/apply")})` } }),
  },
  (t) => eyebrow(t.eyebrow) + h1(t.heading) + p(t.intro) + p(t.body2),
);

/*
  TEAMMATES, WHEN THE TEAM'S MEMBERSHIP CHANGES (lib/team-notify.ts). They
  name the TEAM, never the owner's billing: a teammate shouldn't learn
  from Geekdom that a colleague's card failed or that they chose to leave.
  No email while the owner is merely past due — teammates keep access.
  `team` is the company, else "<owner>'s team".
*/
const TEAM = (v: { name: string; team: string }) => ({ ...NAME(v), team: v.team });

/** The owner canceled at the end of the paid period. */
export const teammateEndingEmail = editable<{ name: string; team: string; endDate: string }>(
  "teammate-ending",
  {
    fields: {
      subject: "Your Geekdom access ends {end date}",
      preheader: "{team}'s team membership won't renew. Nothing changes until {end date}.",
      eyebrow: "Membership",
      heading: "Your access through {team} ends {end date}.",
      intro: "Hi {first name}. {team}'s team membership won't renew, so your Geekdom access ends with it on {end date}. Until then, nothing changes — the portal, rooms and the directory are all yours.",
      body2: "Want to stay on your own? A Solo membership keeps you in the Club.",
      button: "Apply for your own membership",
      note: "Questions? Reply to this email.",
    },
    tokens: (v) => ({ ...TEAM(v), "end date": v.endDate }),
  },
  (t) => eyebrow(t.eyebrow) + h1(t.heading) + p(t.intro) + p(t.body2) + button(url("/apply"), t.button) + muted(t.note),
);

/** The owner changed their mind before the end date. */
export const teammateContinuesEmail = editable<{ name: string; team: string }>(
  "teammate-continues",
  {
    fields: {
      subject: "Your Geekdom access continues",
      preheader: "{team}'s team membership is staying. Nothing changes.",
      eyebrow: "Membership",
      heading: "Good news, {first name} — you're staying.",
      intro: "{team}'s team membership will renew after all, so your access continues as before. Ignore our earlier email.",
      button: "Open the member portal",
    },
    tokens: TEAM,
  },
  (t) => eyebrow(t.eyebrow) + h1(t.heading) + p(t.intro) + button(url("/portal"), t.button),
);

/** The team's membership has ended. */
export const teammateEndedEmail = editable<{ name: string; team: string }>(
  "teammate-ended",
  {
    fields: {
      subject: "Your Geekdom access has ended",
      preheader: "Thanks for being part of the room. The door's open whenever you want back in.",
      eyebrow: "Membership",
      heading: "Thanks for being part of the room, {first name}.",
      intro: "{team}'s team membership has ended, and your portal access with it. You don't owe anything — the team's membership covered you.",
      body2: "The door's open if you'd like to come back on your own.",
      button: "Rejoin Geekdom",
      note: "Public events are still on {calendar link} — come say hello.",
    },
    tokens: (v) => ({ ...TEAM(v), "calendar link": calendar() }),
  },
  (t) => eyebrow(t.eyebrow) + h1(t.heading) + p(t.intro) + p(t.body2) + button(url("/apply"), t.button) + muted(t.note),
);

/** Staff paused the team's membership. */
export const teammatePausedEmail = editable<{ name: string; team: string }>(
  "teammate-paused",
  {
    fields: {
      subject: "Your Geekdom access is paused",
      preheader: "{team}'s team membership is paused for now.",
      eyebrow: "Membership",
      heading: "Your access through {team} is paused.",
      intro: "Hi {first name}. {team}'s team membership is paused for now, so your portal access is off too. It comes back when theirs does, and we'll email you then.",
    },
    tokens: TEAM,
  },
  (t) => eyebrow(t.eyebrow) + h1(t.heading) + p(t.intro),
);

/** The team's membership is active again. */
export const teammateBackEmail = editable<{ name: string; team: string }>(
  "teammate-back",
  {
    fields: {
      subject: "Your Geekdom access is back",
      preheader: "{team}'s team membership is active again.",
      eyebrow: "Membership",
      heading: "Welcome back, {first name}.",
      intro: "{team}'s team membership is active again, and so is your access. Sign in with this email address — we'll send you a link.",
      button: "Sign in",
    },
    tokens: TEAM,
  },
  (t) => eyebrow(t.eyebrow) + h1(t.heading) + p(t.intro) + button(url("/sign-in"), t.button),
);

/*
  A DIRECTORY INTRO (lib/portal/intro-actions.ts): one member asks to meet
  another. Sent BY GEEKDOM with Reply-To set to the asker, so the
  recipient's address stays private until they choose to reply — and
  replying is all it takes. Their headline, topics and note are theirs, in
  code; the words around them are editable.
*/
export const introRequestEmail = editable<{ toName: string; fromName: string; fromHeadline: string; fromTopics: string[]; note: string; profileUrl: string }>(
  "intro-request",
  {
    fields: {
      subject: "{asker} would like to meet you",
      preheader: "A Geekdom member asked for an intro. Reply to answer them directly.",
      eyebrow: "Geekdom Club · Intro",
      heading: "{first name}, {asker} would like to meet you.",
      replyLine: "Reply to this email to answer {asker first name} — it goes straight to them. Your email address stays private until you do.",
      button: "See {asker first name}'s profile",
      note: "Not a fit right now? No reply needed. You can hide from the directory any time at Profile → Edit.",
    },
    labels: { replyLine: "How to reply" },
    tokens: (v) => ({ "first name": firstName(v.toName), asker: v.fromName, "asker first name": firstName(v.fromName) }),
  },
  (t, v) =>
    eyebrow(t.eyebrow) +
    h1(t.heading) +
    (v.fromHeadline ? p(`<strong style="font-weight:500;">${escapeHtml(v.fromName)}</strong> — ${escapeHtml(v.fromHeadline)}`) : "") +
    (v.fromTopics.length ? details([["Ask them about", v.fromTopics.join(", ")]]) : "") +
    p(`&ldquo;${escapeHtml(v.note).replace(/\n/g, "<br>")}&rdquo;`) +
    p(t.replyLine ? `<strong style="font-weight:500;">${t.replyLine}</strong>` : "") +
    button(v.profileUrl, t.button) +
    muted(t.note),
);

/** Sent to BOTH the old and new address when the sign-in email changes. (Not sent today — not in Settings → Emails.) */
export function emailChangedEmail(v: { name: string; oldEmail: string; newEmail: string }): Email {
  return email(
    "Your Geekdom sign-in email changed",
    `You'll now sign in with ${v.newEmail}.`,
    eyebrow("Account") +
      h1("Your sign-in email changed.") +
      p(`Hi ${first(v.name)}. Your Geekdom account now signs in with <strong style="font-weight:500;">${escapeHtml(v.newEmail)}</strong> instead of ${escapeHtml(v.oldEmail)}.`) +
      muted(`Didn't make this change? Email <a href="mailto:${CONTACT_EMAIL}" style="color:${GRAPHITE};">${CONTACT_EMAIL}</a> right away.`),
  );
}

// ─── Joining ────────────────────────────────────────────────────────────────

/** They became a member. Points them into the portal. */
export const memberWelcomeEmail = editable<{ name: string }>(
  "member-welcome",
  {
    fields: {
      subject: "Welcome to Geekdom.",
      preheader: "You're a member. Here's where to start.",
      eyebrow: "Geekdom Club",
      heading: "Welcome, {first name}.",
      intro: `You're a member. The clubhouse is on the third floor of ${LOCATION.building}, open to you around the clock.`,
      stepsIntro: "Three things to do this week:",
      step1: "Fill in your profile. So members know what to ask you about.",
      step2: "Find your people. The directory shows who's building what.",
      step3: "Come to something. This month's events are on your dashboard.",
      button: "Open the member portal",
      note: "Or go straight to {calendar link}.",
    },
    labels: { stepsIntro: "Before the list", step1: "Step 1", step2: "Step 2", step3: "Step 3" },
    tokens: (v) => ({ ...NAME(v), "calendar link": calendar("this month's calendar") }),
  },
  (t) => {
    const steps = [t.step1, t.step2, t.step3].filter(Boolean);
    return (
      eyebrow(t.eyebrow) +
      h1(t.heading) +
      p(t.intro) +
      p(t.stepsIntro) +
      (steps.length
        ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 8px;">
        ${steps
          .map((s, i) => {
            // "Title. The rest." → the title in Medium, the rest muted.
            const dot = s.indexOf(". ");
            const [title, rest] = dot > 0 ? [s.slice(0, dot + 1), s.slice(dot + 2)] : [s, ""];
            return `<tr>
          <td valign="top" style="padding:8px 14px 8px 0;font-family:${MONO};font-size:12px;color:${CONCRETE};">0${i + 1}</td>
          <td style="padding:8px 0;font-family:${SANS};font-size:15px;line-height:1.5;color:${GRAPHITE};"><span style="font-weight:500;">${title}</span>${rest ? ` <span style="color:${CONCRETE};">${rest}</span>` : ""}</td>
        </tr>`;
          })
          .join("")}
      </table>`
        : "") +
      button(url("/portal"), t.button) +
      muted(t.note)
    );
  },
);

/** Management gave someone access to the Geekdom admin (/portal/admin/team). */
export const adminAccessEmail = editable<{ name: string; by: string; role?: string }>(
  "admin-access",
  {
    fields: {
      subject: "You have access to the Geekdom admin",
      preheader: "{by} gave you access{as role}. Sign in with this email address.",
      eyebrow: "Geekdom · Admin",
      heading: "{first name}, you have access to the Geekdom admin.",
      intro: "{by} added you{as role}. Sign in with this email address — there's no password; we'll email you a link each time.",
      button: "Sign in",
      note: "Didn't expect this? Reply to this email and we'll sort it out.",
    },
    tokens: (v) => ({ ...NAME(v), by: v.by, "as role": v.role ? ` as ${v.role}` : "" }),
  },
  (t) => eyebrow(t.eyebrow) + h1(t.heading) + p(t.intro) + button(url("/sign-in"), t.button) + muted(t.note),
);

// ─── Billing ────────────────────────────────────────────────────────────────

const BILLING = url("/portal/profile#billing");

/** `item`: what was paid for — "Club membership" (the default), "Mailbox", or a one-off invoice's description. */
export const receiptEmail = editable<{ name: string; amount: string; date: string; card: string; invoiceNumber: string; item?: string }>(
  "receipt",
  {
    fields: {
      subject: "Your Geekdom receipt — {amount}",
      preheader: "Paid {amount} for {item} on {date}.",
      eyebrow: "Receipt",
      heading: "Thanks, {first name}. You're paid up.",
      button: "View invoices and receipts",
      note: "Your PDF receipt is in the member portal, under Manage billing.",
    },
    tokens: (v) => {
      const item = v.item || "Club membership";
      return { ...NAME(v), amount: v.amount, date: v.date, card: v.card, item: item === "Club membership" ? "your Club membership" : item };
    },
  },
  (t, v) =>
    eyebrow(t.eyebrow) +
    h1(t.heading) +
    details([
      [escapeHtml(v.item || "Club membership"), v.amount],
      ["Paid", v.date],
      ["Card", v.card],
      ["Invoice", v.invoiceNumber],
    ]) +
    button(BILLING, t.button) +
    muted(t.note),
);

/**
 * A ONE-OFF INVOICE to pay (lib/stripe/extras.ts) — a company event in the
 * space, say. Card only, paid with Pay now in their portal: members never
 * see Stripe's own pages.
 */
export const invoiceEmail = editable<{ name: string; total: string; lines: [string, string][]; due: string; number: string }>(
  "invoice",
  {
    fields: {
      subject: "An invoice from Geekdom — {total}",
      preheader: "{total}, due {due date}. Pay it by card in the member portal.",
      eyebrow: "Invoice",
      heading: "Hi {first name}, here's your invoice.",
      button: "Pay it in the portal",
      note: "Sign in, open Profile → Billing, and use Pay now — by card. Questions about it? Reply to this email.",
    },
    tokens: (v) => ({ ...NAME(v), total: v.total, "due date": v.due }),
  },
  (t, v) =>
    eyebrow(t.eyebrow) +
    h1(t.heading) +
    details([...v.lines.map(([d, a]) => [escapeHtml(d), a] as [string, string]), ["Total", v.total], ["Due", v.due], ["Invoice", v.number]]) +
    button(BILLING, t.button) +
    muted(t.note),
);

export const paymentFailedEmail = editable<{ name: string; amount: string; card: string }>(
  "payment-failed",
  {
    fields: {
      subject: "Your Geekdom payment didn't go through",
      preheader: "{card} was declined for {amount}. Update it in a minute — your access continues meanwhile.",
      eyebrow: "Billing",
      heading: "Your payment didn't go through.",
      intro: "Hi {first name}. We tried to charge {card} for your {amount} membership, and it was declined.",
      body2: "Your access continues while you sort it out. Updating your card takes a minute, and we'll retry the payment as soon as you save it.",
      button: "Update your card",
      note: "Cards usually fail because they expired or were replaced. If something else is going on, reply to this email.",
    },
    tokens: (v) => ({ ...NAME(v), amount: v.amount, card: v.card }),
  },
  (t) => eyebrow(t.eyebrow) + h1(t.heading) + p(t.intro) + p(t.body2) + button(BILLING, t.button) + muted(t.note),
);

/** Not sent today — not in Settings → Emails. */
export function cardExpiringEmail(v: { name: string; card: string; exp: string }): Email {
  return email(
    "Your card on file expires soon",
    `${v.card} expires ${v.exp}. Update it so your membership doesn't skip a beat.`,
    eyebrow("Billing") +
      h1("Your card expires soon.") +
      p(`Hi ${first(v.name)}. ${escapeHtml(v.card)} expires at the end of ${escapeHtml(v.exp)}. Update it now so your next payment goes through without a hitch.`) +
      button(BILLING, "Update your card"),
  );
}

/**
 * A complimentary membership (a perk tag — lib/perks.ts) ends in about 30
 * days. Three versions (lib/stripe/after-comp.ts decides): billing STARTS by
 * itself that day on the card on file; there's no usable card, and they add
 * one; or nothing automatic applies, and the Club team follows up.
 */
type CompVars = {
  name: string;
  label: string;
  endDate: string;
  next: { kind: "billing"; amount: string; card: string } | { kind: "no_card" } | { kind: "team" };
};
const COMP = (v: CompVars) => ({ ...NAME(v), perk: v.label, "end date": v.endDate });

const compBillingEmail = editable<CompVars>(
  "comp-ending",
  {
    fields: {
      subject: "Your complimentary membership ends {end date}",
      preheader: "Your monthly billing starts {end date}. Here's the amount and the card.",
      eyebrow: "Membership",
      heading: "Your complimentary membership is almost up.",
      intro: "Hi {first name}. Your complimentary membership, courtesy of {perk}, ends on {end date}.",
      body2: "Your membership carries on without a gap. There's nothing to do if that card's still right. To change it, or to cancel, open billing in the member portal.",
      button: "Review billing",
    },
    tokens: COMP,
  },
  (t, v) =>
    eyebrow(t.eyebrow) +
    h1(t.heading) +
    p(t.intro) +
    details([
      ["Billing starts", v.endDate],
      ["Amount", v.next.kind === "billing" ? `${v.next.amount}/month` : ""],
      ["Card", v.next.kind === "billing" ? v.next.card : ""],
    ]) +
    p(t.body2) +
    button(BILLING, t.button),
);

const compAddCardEmail = editable<CompVars>(
  "comp-ending-add-card",
  {
    fields: {
      subject: "Your complimentary membership ends {end date}",
      preheader: "Add a card to keep your membership after {end date}.",
      eyebrow: "Membership",
      heading: "Keep your membership going.",
      intro: "Hi {first name}. Your complimentary membership, courtesy of {perk}, ends on {end date}.",
      body2: "To keep your membership after that, we need a current card on file. Add one in the member portal. You won't be charged before {end date}.",
      button: "Add a card",
    },
    tokens: COMP,
  },
  (t) => eyebrow(t.eyebrow) + h1(t.heading) + p(t.intro) + p(t.body2) + button(BILLING, t.button),
);

const compTeamEmail = editable<CompVars>(
  "comp-ending-team",
  {
    fields: {
      subject: "Your complimentary membership ends {end date}",
      preheader: "The Club team will be in touch about what comes next.",
      eyebrow: "Membership",
      heading: "Your complimentary membership is almost up.",
      intro: "Hi {first name}. Your complimentary membership, courtesy of {perk}, ends on {end date}.",
      body2: "The Club team will be in touch about what comes next. Questions before then? Reply to this email.",
      button: "Open the member portal",
    },
    tokens: COMP,
  },
  (t) => eyebrow(t.eyebrow) + h1(t.heading) + p(t.intro) + p(t.body2) + button(BILLING, t.button),
);

export function compEndingEmail(v: CompVars): Email {
  return v.next.kind === "billing" ? compBillingEmail(v) : v.next.kind === "no_card" ? compAddCardEmail(v) : compTeamEmail(v);
}

/** Management ended a free period EARLY and billing was already scheduled: the new date, a week's notice. */
export const compEndedEarlyEmail = editable<{ name: string; label: string; date: string; amount: string; card: string }>(
  "comp-ended-early",
  {
    fields: {
      subject: "Your Geekdom billing starts {start date}",
      preheader: "Your complimentary membership has ended. Here's the date, the amount and the card.",
      eyebrow: "Membership",
      heading: "Your billing date has changed.",
      intro: "Hi {first name}. Your complimentary membership, courtesy of {perk}, has ended, so your monthly billing starts sooner than planned.",
      body2: "Your membership carries on without a gap. To change your card, or to cancel, open billing in the member portal. If this doesn't look right, reply to this email.",
      button: "Review billing",
    },
    tokens: (v) => ({ ...NAME(v), perk: v.label, "start date": v.date }),
  },
  (t, v) =>
    eyebrow(t.eyebrow) +
    h1(t.heading) +
    p(t.intro) +
    details([
      ["Billing starts", v.date],
      ...(v.amount ? [["Amount", `${v.amount}/month`] as [string, string]] : []),
      ["Card", v.card],
    ]) +
    p(t.body2) +
    button(BILLING, t.button),
);

export const cancellationConfirmedEmail = editable<{ name: string; endDate: string }>(
  "cancellation-confirmed",
  {
    fields: {
      subject: "Your Geekdom membership is set to end",
      preheader: "You keep full access until {end date}. Changed your mind? It takes one click.",
      eyebrow: "Membership",
      heading: "We're sorry to see you go.",
      intro: "Hi {first name}. Your membership is canceled and won't renew.",
      body2: "Changed your mind? You can keep your membership any time before then.",
      button: "Keep my membership",
    },
    tokens: (v) => ({ ...NAME(v), "end date": v.endDate }),
  },
  (t, v) =>
    eyebrow(t.eyebrow) +
    h1(t.heading) +
    p(t.intro) +
    details([
      ["Access until", v.endDate],
      ["Further charges", "None"],
    ]) +
    p(t.body2) +
    button(BILLING, t.button),
);

export const membershipEndedEmail = editable<{ name: string }>(
  "membership-ended",
  {
    fields: {
      subject: "Your Geekdom membership has ended",
      preheader: "Thanks for being part of the room. The door's open whenever you want back in.",
      eyebrow: "Membership",
      heading: "Thanks for being part of the room, {first name}.",
      intro: "Your membership has ended, and your portal access with it. Nothing else is owed.",
      body2: "Whatever you're building next, the door's open. Come back any time.",
      button: "Rejoin Geekdom",
      note: "Public events are still on {calendar link} — come say hello.",
    },
    tokens: (v) => ({ ...NAME(v), "calendar link": calendar() }),
  },
  (t) => eyebrow(t.eyebrow) + h1(t.heading) + p(t.intro) + p(t.body2) + button(url("/apply"), t.button) + muted(t.note),
);

/** Staff paused a membership that isn't billed through Stripe (Members → status Paused). */
export const membershipPausedEmail = editable<{ name: string }>(
  "membership-paused",
  {
    fields: {
      subject: "Your Geekdom membership is paused",
      preheader: "Your portal access is paused for now. Nothing is owed.",
      eyebrow: "Membership",
      heading: "Your membership is paused, {first name}.",
      intro: "The Club team has paused your membership, so your member portal access is off for now. Nothing is owed while it's paused.",
      body2: "When you're ready to come back, reply to this email and we'll switch it on again.",
      note: "Public events are still on {calendar link}.",
    },
    tokens: (v) => ({ ...NAME(v), "calendar link": calendar() }),
  },
  (t) => eyebrow(t.eyebrow) + h1(t.heading) + p(t.intro) + p(t.body2) + muted(t.note),
);

/** Staff reactivated a paused or ended membership (Members → status Active). */
export const membershipActiveAgainEmail = editable<{ name: string }>(
  "membership-active-again",
  {
    fields: {
      subject: "Your Geekdom membership is active again",
      preheader: "Welcome back. Your member portal is open.",
      eyebrow: "Membership",
      heading: "Welcome back, {first name}.",
      intro: "Your membership is active again, and your member portal is open. Sign in with this email address — we'll send you a link.",
      button: "Sign in",
    },
    tokens: NAME,
  },
  (t) => eyebrow(t.eyebrow) + h1(t.heading) + p(t.intro) + button(url("/sign-in"), t.button),
);

export const welcomeBackEmail = editable<{ name: string; nextPayment: string }>(
  "welcome-back",
  {
    fields: {
      subject: "Your Geekdom membership continues",
      preheader: "Cancellation undone. Nothing else changes.",
      eyebrow: "Membership",
      heading: "Glad you're staying, {first name}.",
      intro: "Your cancellation is undone, and your membership continues as before.",
      button: "Open the member portal",
    },
    tokens: NAME,
  },
  (t, v) => eyebrow(t.eyebrow) + h1(t.heading) + p(t.intro) + details([["Next payment", v.nextPayment]]) + button(url("/portal"), t.button),
);
