import "server-only";
import { createHash } from "node:crypto";
import type Stripe from "stripe";
import { getStripe } from "@/lib/stripe/server";

/**
 * IDEMPOTENCY KEYS for every Stripe create that moves money or makes a
 * customer (December 2026, from the next-angels review).
 *
 * The SDK already retries a dropped connection with its own key, so the gap
 * this closes is the SAME ACTION ARRIVING TWICE: two tabs, two staff on one
 * member, a click that lands twice. Stripe answers a repeated key with the
 * first object instead of making a second, for 24 hours.
 *
 * The key is the action, its parameters, and the VERSION of the record it
 * starts from (the member's `updatedAt`). Two requests made from the same
 * state get one object; anything that succeeds writes the record, so the
 * next deliberate attempt (after an undo, a removal, a cancel) has a new key
 * and makes a new object — never a replay of the old one.
 */
export function idempotencyKey(action: string, parts: unknown[]): string {
  const hash = createHash("sha256").update(JSON.stringify([action, ...parts])).digest("hex").slice(0, 40);
  return `gk-${action}-${hash}`;
}

/** A record's version for a key: its last write, in ms. */
export function versionOf(record: { updatedAt?: { toMillis(): number } | null } | null | undefined): number {
  try {
    return record?.updatedAt?.toMillis() ?? 0;
  } catch {
    return 0;
  }
}

/**
 * A subscription a create handed back, as it is NOW, and still live.
 *
 * Stripe answers a repeated key by replaying its first response — which
 * says active or trialing even if that subscription has since been canceled
 * (a failed move rolls its new one back). Replays carry the
 * `Idempotent-Replayed` header, so only those are read again; a record is
 * never pointed at a subscription that has ended.
 */
export async function liveSubscription(sub: Stripe.Response<Stripe.Subscription>): Promise<Stripe.Subscription> {
  const headers = sub.lastResponse?.headers as Record<string, string | string[] | undefined> | undefined;
  const replayed = String(headers?.["idempotent-replayed"] ?? "") === "true";
  const current = replayed ? await getStripe().subscriptions.retrieve(sub.id) : sub;
  if (current.status === "canceled" || current.status === "incomplete_expired") {
    throw new Error("That was already tried and taken back a moment ago. Refresh and try again.");
  }
  return current;
}
