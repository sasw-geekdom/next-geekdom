/*
  THE MOVE FROM COWORKS (Geekdom, December 2026): members on the legacy
  coworking plans have until February to move to the Club membership.

  Geekdom said "till February" — THE EXACT DATE IS TO CONFIRM. This is the
  one place it lives: the Overview counts down to it, and nothing bills or
  cancels by it. Change it here when Geekdom names the day.
*/
export const COWORKS_DEADLINE = "2027-02-28";

/**
 * THE CLUB MAILBOX STARTS JANUARY 1 (Geekdom, December 2026): $50/month from
 * then. Until it, members' mailboxes stay on Coworks at $20, so the site
 * doesn't add one (lib/stripe/extras.ts addMailbox refuses; the review says why).
 */
export const CLUB_MAILBOX_FROM = "2027-01-01";
export const clubMailboxOpen = (now = Date.now()) => now >= Date.parse(`${CLUB_MAILBOX_FROM}T06:00:00Z`); // midnight Central

/** "February 28" — the deadline as people say it. */
export const coworksDeadlineLabel = () =>
  new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", month: "long", day: "numeric" }).format(new Date(`${COWORKS_DEADLINE}T18:00:00Z`));

/** Whole days from now to the deadline (0 on the day, negative after). */
export const daysToCoworksDeadline = (now = Date.now()) => Math.ceil((Date.parse(`${COWORKS_DEADLINE}T18:00:00Z`) - now) / 86_400_000);
