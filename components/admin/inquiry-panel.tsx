"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ADMIN_LABEL } from "@/components/admin/admin-ui";
import { DecisionButtons } from "@/components/admin/decision-buttons";
import { moveInquiry, saveInquiryNotes, setRoomNeeded } from "@/lib/admin/inquiry-actions";
import type { Inquiry } from "@/lib/admin/inquiries";
import { requestHref } from "@/lib/inquiries";
import { Button, buttonClass } from "@/components/ui/button";
import { Field, Textarea } from "@/components/ui/field";
import { cn } from "@/lib/utils";

/*
  A REQUEST'S SIDE COLUMN (event requests, Studio partners), in the
  application's pattern (review-panel.tsx): read, then act.

    New        Contact and notes, then the YES OR NO pinned in view
    Accepted   an event: ROOMS, because holding one is what follows a yes.
               Accepting STAYS on the request for that reason; everything
               else moves on to the next one in the list.
    Decided    "Reopen as new", quietly.

  NOTES are the only place to write (two boxes both called "note" confused a
  first-time admin — Jesse). RequestProvider holds them for the whole page,
  so answering saves notes typed but not saved.
*/

type Result = { ok: boolean; message: string };
type Move = "accept" | "decline" | "reopen";

interface RequestState {
  inquiry: Inquiry;
  notes: string;
  setNotes: (v: string) => void;
  pending: string | null;
  result: (Result & { key: string }) | null;
  run: (key: string, fn: () => Promise<Result>) => Promise<void>;
  move: (m: Move) => Promise<void>;
}

const Ctx = React.createContext<RequestState | null>(null);
const useRequest = () => {
  const c = React.useContext(Ctx);
  if (!c) throw new Error("Outside RequestProvider");
  return c;
};

export function RequestProvider({ inquiry, afterHref, children }: { inquiry: Inquiry; /** Where an answer lands: the next request in the list, or the list. */ afterHref: string; children: React.ReactNode }) {
  const router = useRouter();
  const [notes, setNotes] = React.useState(inquiry.notes);
  const [pending, setPending] = React.useState<string | null>(null);
  const [result, setResult] = React.useState<RequestState["result"]>(null);

  async function run(key: string, fn: () => Promise<Result>) {
    setPending(key);
    setResult(null);
    const res = await fn();
    setResult({ ...res, key });
    setPending(null);
    router.refresh();
  }

  async function move(m: Move) {
    setPending(m);
    setResult(null);
    if (notes !== inquiry.notes) {
      const saved = await saveInquiryNotes(inquiry.id, notes);
      if (!saved.ok) {
        setResult({ ...saved, key: m });
        setPending(null);
        return;
      }
    }
    const res = await moveInquiry(inquiry.id, m);
    const said = `done=${encodeURIComponent(`${inquiry.company}: ${res.message}`)}`;
    if (res.ok && m === "accept" && inquiry.kind === "event") {
      // STAY: the next step is a room. The address follows it to the Accepted list.
      router.replace(`${requestHref(inquiry)}?status=accepted&${said}`);
    } else if (res.ok && m !== "reopen") {
      router.push(`${afterHref}${afterHref.includes("?") ? "&" : "?"}${said}`);
      return;
    } else {
      setResult({ ...res, key: m });
      router.refresh();
    }
    setPending(null);
  }

  return <Ctx.Provider value={{ inquiry, notes, setNotes, pending, result, run, move }}>{children}</Ctx.Provider>;
}

/** Each message shows beside the control that caused it. */
function Message({ keys }: { keys: string[] }) {
  const { result } = useRequest();
  if (!result || !keys.includes(result.key)) return null;
  return (
    <p role={result.ok ? "status" : "alert"} className={cn("mt-3 text-sm", result.ok ? "text-graphite" : "text-geekdom-red")}>
      {result.message}
    </p>
  );
}

const CARD = "border border-border bg-bone-light p-5";
const QUIET = "text-sm text-muted-foreground underline decoration-border underline-offset-2 hover:text-graphite hover:decoration-graphite";

function Reopen() {
  const { pending, move } = useRequest();
  return (
    <p className="mt-4 border-t border-border pt-3 text-xs text-muted-foreground">
      <button type="button" disabled={pending !== null} onClick={() => move("reopen")} className={QUIET}>
        {pending === "reopen" ? "Reopening…" : "Reopen as new"}
      </button>{" "}
      — no email.
      <Message keys={["reopen"]} />
    </p>
  );
}

/** NEW: yes or no. */
export function RequestDecision({ accept, decline }: { accept: { label: string; hint: string }; decline: { label: string; hint: string } }) {
  const { inquiry, pending, move } = useRequest();
  return (
    <section className={CARD} aria-labelledby="next-step">
      <h2 id="next-step" className={cn(ADMIN_LABEL, "text-graphite")}>
        {inquiry.kind === "event" ? "Can Geekdom host it?" : "Is it worth a conversation?"}
      </h2>
      <DecisionButtons
        choices={[
          { key: "accept" as const, ...accept, confirm: "Accept and email them", primary: true },
          { key: "decline" as const, ...decline, confirm: "Decline and email them" },
        ]}
        busy={pending !== null}
        onDecide={move}
        note={`Either answer emails ${inquiry.name.split(" ")[0] || "them"}. You’ll confirm first.`}
      />
      <Message keys={["accept", "decline"]} />
    </section>
  );
}

/** DECIDED, with nothing left to do here: what was said, and the way back. */
export function RequestDecided() {
  const { inquiry } = useRequest();
  return (
    <section className={CARD} aria-labelledby="next-step">
      <h2 id="next-step" className={cn(ADMIN_LABEL, "text-graphite")}>Next step</h2>
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
        {inquiry.status === "accepted" ? "Reach out to them. They've been told we'd like to talk." : "Nothing. They've had a kind no."}
      </p>
      <Reopen />
    </section>
  );
}

/**
 * AN EVENT'S ROOMS. Accepted, this IS the next step: hold a room, or say it
 * doesn't need one, which is what takes it off the Overview's reminder.
 */
export function RequestRooms({ holds }: { holds: { id: string; href: string; label: string }[] }) {
  const { inquiry, pending, run } = useRequest();
  const accepted = inquiry.status === "accepted";
  const waiting = accepted && holds.length === 0 && !inquiry.roomNotNeeded;
  if (inquiry.status === "declined" && holds.length === 0) return null;
  const hold = `/portal/admin/rooms?inquiry=${inquiry.id}`;
  return (
    <section className={CARD} aria-labelledby="rooms-title">
      <h2 id="rooms-title" className={cn(ADMIN_LABEL, "text-graphite")}>{waiting ? "Next step: hold a room" : "Rooms"}</h2>
      {holds.length > 0 ? (
        <ul className="mt-2 flex flex-col gap-2 text-sm">
          {holds.map((h) => (
            <li key={h.id}>
              <Link href={h.href} className="text-graphite underline decoration-clay decoration-1 underline-offset-2">
                {h.label}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          {inquiry.roomNotNeeded ? "This one doesn't need a room." : waiting ? "They've been told we'd like to host it. Agree on a date with them, then hold the room." : "No room held yet."}
        </p>
      )}
      {inquiry.status !== "declined" && (
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
          <Link href={hold} className={waiting ? buttonClass("ink", "sm") : "text-sm text-graphite underline decoration-clay decoration-1 underline-offset-2"}>
            {holds.length ? "Hold another room" : "Hold a room"}
          </Link>
          {accepted && holds.length === 0 && (
            <button type="button" disabled={pending !== null} onClick={() => run("room", () => setRoomNeeded(inquiry.id, Boolean(inquiry.roomNotNeeded)))} className={QUIET}>
              {pending === "room" ? "Saving…" : inquiry.roomNotNeeded ? "It needs a room after all" : "It doesn’t need a room"}
            </button>
          )}
        </div>
      )}
      <Message keys={["room"]} />
      {accepted && <Reopen />}
    </section>
  );
}

export function RequestNotes() {
  const { inquiry, notes, setNotes, pending, run } = useRequest();
  return (
    <section className={CARD}>
      <Field label="Notes" htmlFor="inq-notes">
        <Textarea id="inq-notes" value={notes} onChange={(e) => setNotes(e.target.value)} className="min-h-24" placeholder="Dates offered, quotes, who's following up…" />
      </Field>
      <Button variant="outline" size="sm" className="mt-3" disabled={pending !== null || notes === inquiry.notes} onClick={() => run("notes", () => saveInquiryNotes(inquiry.id, notes))}>
        {pending === "notes" ? "Saving…" : "Save notes"}
      </Button>
      <Message keys={["notes"]} />
    </section>
  );
}
