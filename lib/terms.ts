/*
  THE TERMS OF MEMBERSHIP — what a member agrees to before the portal opens
  (Geekdom, November 2026: "member should not be able to view the member
  portal until we capture that").

  The agreement is RECORDED, with the version agreed to, on the member
  (`MemberDoc.terms`). The TEXT and its VERSION are Management's to change in
  the admin (Settings → Terms of Membership; lib/terms-server.ts), not a
  developer's (Jesse, December 2026). Publishing a NEW VERSION asks every
  member to agree again at their next visit; a SMALL FIX (a typo, a link)
  keeps the version, so nobody is asked again.

  This file is safe for the browser: no database. The current version comes
  from lib/terms-server.ts and is passed in.
*/
export const TERMS_PATH = "/terms";

/**
 * The version of the text written into app/(site)/terms/page.tsx — current
 * until Management publishes the first version from the admin.
 */
export const BASE_TERMS_VERSION = "2026-11";

export interface TermsAgreement {
  version: string;
  /** ISO. */
  acceptedAt: string;
}

/** Has this member agreed to the CURRENT terms? `current` is currentTermsVersion() (lib/terms-server.ts). */
export const termsCurrent = (t: { version?: string } | null | undefined, current: string) => Boolean(t?.version) && t?.version === current;
