import { NextResponse, type NextRequest } from "next/server";
import { Timestamp } from "firebase-admin/firestore";
import { getResend } from "@/lib/email/resend";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS, type EmailLogDoc } from "@/lib/firebase/collections";
import { env } from "@/lib/env";

/*
  RESEND'S DELIVERY EVENTS → the email log (lib/email/log.ts), so a
  member's History says "delivered" or "bounced", not just "sent".

  Set up once in Resend → Webhooks: this URL on the live site, events
  email.delivered, email.delivery_delayed, email.bounced,
  email.complained and email.failed; its signing secret is
  RESEND_WEBHOOK_SECRET. Unset, this refuses everything (fails closed) and
  the log simply stays at "sent".

  Statuses only move forward: a late "delayed" never overwrites
  "delivered", and a bounce or complaint is final.
*/

type Status = EmailLogDoc["status"];
const RANK: Record<Status, number> = { sent: 0, delayed: 1, delivered: 2, failed: 3, bounced: 3, complained: 4 };
const FROM_EVENT: Record<string, Status> = {
  "email.delivered": "delivered",
  "email.delivery_delayed": "delayed",
  "email.bounced": "bounced",
  "email.complained": "complained",
  "email.failed": "failed",
};

export async function POST(request: NextRequest) {
  const secret = env(process.env.RESEND_WEBHOOK_SECRET);
  if (!secret) return NextResponse.json({ ok: false, error: "not configured" }, { status: 503 });
  const payload = await request.text();
  let event: { type: string; data?: { email_id?: string } };
  try {
    event = getResend().webhooks.verify({ payload, headers: { id: request.headers.get("svix-id") ?? "", timestamp: request.headers.get("svix-timestamp") ?? "", signature: request.headers.get("svix-signature") ?? "" }, webhookSecret: secret }) as typeof event;
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
  const status = FROM_EVENT[event.type];
  const id = event.data?.email_id;
  if (!status || !id) return NextResponse.json({ ok: true, ignored: event.type });

  const snap = await getAdminDb().collection(COLLECTIONS.emailLog).where("resendId", "==", id).limit(5).get();
  await Promise.all(
    snap.docs.map((d) => {
      const cur = (d.data() as EmailLogDoc).status;
      return RANK[status] > RANK[cur] ? d.ref.update({ status, statusAt: Timestamp.now() }) : null;
    }),
  );
  return NextResponse.json({ ok: true, updated: snap.size });
}
