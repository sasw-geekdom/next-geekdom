/*
  EVERY MEMBER KEEPS A CARD ON FILE (Geekdom, December 28, 2026) — the one
  rule, PURE, read by the welcome flow, the server that finishes it and the
  dashboard's reminder.

  Geekdom wants billing set up during onboarding so payments run themselves.
  So the Membership step CONFIRMS the card Stripe has, with a way to change
  it, or asks for one. Complimentary members too: their card is there when
  the free period ends. Only a teammate is exempt — their team's owner pays.
  An expired card is no card.

  NO PRICES (Jesse, same day): members know what they pay before they're
  invited, and the figure shown was wrong for 21 of 77 — the list price,
  without a Coworks discount or a mailbox.

  "unknown" IS NOT "no card". When Stripe can't be read, say that and offer
  to try again: it used to ask paying members for a card they already had.
*/
export interface CardOnFile {
  label: string; // "Visa •••• 4242"
  exp: string; // "08/28"
  expired: boolean;
}

export type MembershipCase =
  | { kind: "team"; owner: string; company: string }
  | { kind: "unknown" }
  | (
      | { kind: "complimentary"; label: string; until: string | null }
      /** A Club subscription. `coworks`: one Coworks still runs. */
      | { kind: "paying"; coworks: boolean }
      /** No Club subscription yet. `other`: Coworks plans they pay for. */
      | { kind: "unbilled"; other: string[] }
    ) & {
      card: CardOnFile | null;
      /** This copy of the site can save a card (not view-only, Stripe connected). */
      canAdd: boolean;
    };

/** Do they still have to add (or replace) a card? Never where one can't be saved. */
export const needsCard = (m: MembershipCase): boolean => m.kind !== "team" && m.kind !== "unknown" && m.canAdd && (!m.card || m.card.expired);

/** "12/27" is good through the end of December 2027. */
export function cardExpired(exp: string, now: Date): boolean {
  const [month, year] = exp.split("/").map(Number);
  if (!month || Number.isNaN(year)) return false;
  return now.getTime() >= Date.UTC(2000 + year, month, 1);
}
