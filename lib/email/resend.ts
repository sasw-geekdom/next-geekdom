import "server-only";

import { Resend } from "resend";
import { env, envOr, hasEnv } from "@/lib/env";
import { ON_LIVE_DOMAIN } from "@/lib/preview";
import { withEdits } from "@/lib/email/edits";
import { logEmail } from "@/lib/email/log";
import type { Email } from "@/lib/email/member-templates";

/**
 * Lazily constructed.
 *
 * `new Resend(undefined)` THROWS ("Missing API key") at construction, and a
 * module-scope client turns that into a build failure: Next evaluates every
 * route module while collecting page data, so one unset variable fails
 * `next build` on a machine that was never going to send mail anyway. Deferring
 * construction to the first real send keeps the build honest and puts the error
 * where it belongs — at the call site, where `sendSafely` already handles it.
 */
let client: Resend | null = null;

export function getResend(): Resend {
  if (!client) client = new Resend(process.env.RESEND_API_KEY);
  return client;
}

/**
 * From address must be on a Resend-verified domain. Until send.geekdom.com is
 * verified, onboarding@resend.dev works but only delivers to the account owner
 * — which looks exactly like "email is broken" if you forget.
 */
export const EMAIL_FROM =
  envOr(process.env.RESEND_FROM, "Geekdom <onboarding@resend.dev>");

export const EMAIL_REPLY_TO = env(process.env.RESEND_REPLY_TO);

/**
 * TEST SAFETY: every email goes to this one inbox instead, on any copy that
 * isn't geekdom.com. Set it on Vercel's Preview environment and in local
 * testing, so a reviewer approving a test application never emails a real
 * applicant — or club@ — from a preview. The real recipients ride along in
 * the subject. Ignored on the live domain, whatever it's set to.
 */
const redirectTo = () => (ON_LIVE_DOMAIN ? undefined : env(process.env.EMAIL_REDIRECT_TO));

/** The team: told when an application is ready for team review. */
export const TEAM_NOTIFY_TO = (
  envOr(process.env.TEAM_NOTIFY_EMAILS, "club@geekdom.com")
)
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

/**
 * Who hears about a NEW application — the initial reviewer (Monica). Falls
 * back to the team list until APPLICATION_REVIEW_EMAILS is set.
 */
export const INITIAL_REVIEW_TO = (env(process.env.APPLICATION_REVIEW_EMAILS) ?? TEAM_NOTIFY_TO.join(","))
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

const list = (raw: string | undefined) =>
  (env(raw) ?? TEAM_NOTIFY_TO.join(","))
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

/** Who hears about a new event request, and a new Studio partner inquiry. Both fall back to the team list. */
export const EVENTS_NOTIFY_TO = list(process.env.EVENTS_NOTIFY_EMAILS);
export const PARTNER_NOTIFY_TO = list(process.env.PARTNER_NOTIFY_EMAILS);
/** A new Team & Enterprise inquiry. Leslie's spec names club@, so that's the fallback, not the team list. */
export const LEADS_NOTIFY_TO = envOr(process.env.LEADS_NOTIFY_EMAILS, "club@geekdom.com")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

/** Where a send really goes: EMAIL_REDIRECT_TO on a review copy, else the real address. */
export function deliveryFor(to: string | string[], subject: string): { to: string | string[]; subject: string; redirected: boolean } {
  const REDIRECT_TO = redirectTo();
  return REDIRECT_TO ? { to: REDIRECT_TO, subject: `[to ${[to].flat().join(", ")}] ${subject}`, redirected: true } : { to, subject, redirected: false };
}

/**
 * Send, but never let a mail failure fail the request that triggered it.
 *
 * An application that saved to Firestore is a success even if the confirmation
 * bounces — the submitter should not see an error and re-submit, creating a
 * duplicate. Failures are logged for the server owner to notice.
 *
 * Takes the whole EMAIL (December 2026): staff's saved wording is applied
 * here (lib/email/edits.ts), so no call site has to know edits exist, and
 * every send is recorded (lib/email/log.ts) for the member's History.
 */
export async function sendSafely(payload: {
  to: string | string[];
  mail: Email;
  replyTo?: string;
  /** "[Test] " for Settings → Emails' test sends. */
  subjectPrefix?: string;
}): Promise<boolean> {
  const mail = await withEdits(payload.mail);
  const subject = `${payload.subjectPrefix ?? ""}${mail.subject}`;
  if (!hasEnv(process.env.RESEND_API_KEY)) {
    console.warn("[email] RESEND_API_KEY not set — skipping:", subject);
    return false;
  }

  try {
    const send = deliveryFor(payload.to, subject);
    const { data, error } = await getResend().emails.send({
      from: EMAIL_FROM,
      to: send.to,
      subject: send.subject,
      html: mail.html,
      text: mail.text,
      replyTo: payload.replyTo ?? EMAIL_REPLY_TO,
    });

    if (error) {
      console.error("[email] resend rejected:", subject, error);
      return false;
    }
    if (!payload.subjectPrefix) {
      await logEmail(
        [payload.to].flat().map((to) => ({ to, key: mail.edit?.key ?? "other", subject, resendId: data?.id ?? null, ...(send.redirected ? { redirected: true } : {}) })),
      );
    }
    return true;
  } catch (error) {
    console.error("[email] send threw:", subject, error);
    return false;
  }
}
