"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ADMIN_LABEL, Status, Table, Td, Th, Tr } from "@/components/admin/admin-ui";
import { cn } from "@/lib/utils";
import { moveManyToClub, moveToClubBilling, undoMoveToClub } from "@/lib/admin/stripe-actions";
import { draftCoworksHeadsUp } from "@/lib/admin/broadcast-actions";
import type { CoworksMove, CoworksPlan, CoworksRow } from "@/lib/admin/coworks-move";

/*
  MOVE FROM COWORKS — TEMPORARY (see app/portal/admin/coworks/page.tsx).

  Top to bottom, the order the team works in: how a move works (one dashed
  paragraph), then READY (one click each, or Move all after a review), the
  heads-up email for those members, MOVED (with Undo until the first
  charge), then the ones that need a conversation, and the ones that need
  Geekdom's decision. Every name opens the member's record.

  Management moves; Staff read. On a view-only copy (staging) everything
  reads, and the moves say they happen on the live site.
*/

const date = (iso: string | null) =>
  iso ? new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", month: "short", day: "numeric", year: "numeric" }).format(new Date(iso)) : "—";
const usd = (cents: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: cents % 100 ? 2 : 0 }).format(cents / 100);
const planLine = (p: CoworksPlan) => `${p.name} · ${usd(p.monthlyCents)}/mo`;
/** "$100 → $100": their whole monthly bill, before and after. */
const change = (r: CoworksRow) => (r.nowCents === undefined || r.afterCents === undefined ? "—" : `${usd(r.nowCents)} → ${usd(r.afterCents)}/mo`);
const memberHref = (id: string) => `/portal/admin/members?m=${id}`;

type Result = { ok: boolean; message: string };

export function CoworksMoveManager({ data, management, viewOnly }: { data: CoworksMove; management: boolean; viewOnly: boolean }) {
  const router = useRouter();
  const act = management && !viewOnly;
  const [pending, startTransition] = React.useTransition();
  const [message, setMessage] = React.useState<Result | null>(null);
  const [reviewAll, setReviewAll] = React.useState(false);
  const [results, setResults] = React.useState<Record<string, Result>>({});
  const [confirming, setConfirming] = React.useState<{ kind: "move" | "undo"; id: string } | null>(null);

  const after = (r: Result) => {
    setMessage(r);
    router.refresh();
  };
  const moveOne = (id: string) =>
    startTransition(async () => {
      const r = await moveToClubBilling(id);
      setResults((x) => ({ ...x, [id]: r }));
      setConfirming(null);
      after(r);
    });
  const undo = (id: string) =>
    startTransition(async () => {
      const r = await undoMoveToClub(id);
      // Back under Ready, movable again: drop what the earlier move said about them.
      if (r.ok) setResults((x) => Object.fromEntries(Object.entries(x).filter(([k]) => k !== id)));
      setConfirming(null);
      after(r);
    });
  const moveAll = () =>
    startTransition(async () => {
      const r = await moveManyToClub(data.ready.map((x) => x.memberId));
      setResults(Object.fromEntries(r.results.map((x) => [x.memberId, { ok: x.ok, message: x.message }])));
      setReviewAll(false);
      after(r);
    });
  const headsUp = (ids: string[]) =>
    startTransition(async () => {
      const r = await draftCoworksHeadsUp(ids);
      if (r.ok && r.id) router.push(`/portal/admin/emails/members/${r.id}`);
      else setMessage(r);
    });

  const remaining = data.ready.length + data.conversation.length + data.decision.length;

  return (
    <div className="flex flex-col gap-10">
      {/* Where things stand, and how a move works — once. */}
      <div className="flex flex-col gap-3">
        <p className="text-sm text-graphite">
          <span className="font-medium tabular-nums">{data.ready.length}</span> ready to move ·{" "}
          <span className="font-medium tabular-nums">{data.moved.length}</span> moved ·{" "}
          <span className="font-medium tabular-nums">{data.conversation.length}</span> need a conversation ·{" "}
          <span className="font-medium tabular-nums">{data.decision.length}</span> need Geekdom&rsquo;s decision
          {data.sandbox && <span className="text-muted-foreground"> · sandbox data</span>}
        </p>
        <div className="max-w-3xl border border-dashed border-border px-4 py-3 text-sm leading-relaxed text-muted-foreground">
          <strong className="font-medium text-graphite">How a move works.</strong> One click starts their Club billing on our side at the moment their Coworks plan would renew, and stops the Coworks plan from renewing. Same card, nobody charged twice, and nothing to do in Coworks. It&rsquo;s undoable until their first Club charge. Anyone who&rsquo;d pay more isn&rsquo;t in this list, and can&rsquo;t be moved until you&rsquo;ve decided.
          {!management && " Management moves members; everyone can see the list."}
          {management && viewOnly && " This copy shows real billing but can't change it — the moves happen on the live site."}
        </div>
        {message && (
          <p role={message.ok ? "status" : "alert"} className={cn("text-sm", message.ok ? "text-graphite" : "text-geekdom-red")}>
            {message.message}
          </p>
        )}
        {remaining === 0 && data.moved.length > 0 && (
          <p className="text-sm text-graphite">Everyone in the Club is moved. You&rsquo;re done with Coworks billing.</p>
        )}
      </div>

      {/* READY — one click each, or all of them after one review. */}
      <Section
        title="Ready to move"
        count={data.ready.length}
        note="A Club plan Coworks set up, with a card on file. Moving changes nothing they pay."
        actions={
          data.ready.length > 0 && (
            <>
              <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => headsUp(data.ready.map((r) => r.memberId))}>
                Draft the heads-up email
              </Button>
              {management && (
                <Button type="button" variant="ink" size="sm" disabled={pending || !act} onClick={() => setReviewAll(true)}>
                  Move all {data.ready.length}…
                </Button>
              )}
            </>
          )
        }
      >
        {reviewAll && (
          <div className="mb-4 border-2 border-graphite bg-bone-light p-4 text-sm">
            <p className="font-medium text-graphite">Move all {data.ready.length}?</p>
            <p className="mt-1 text-muted-foreground">
              Each member&rsquo;s Club billing starts on the date below, on the card shown, and their Coworks plan stops renewing. No email goes to them — send the heads-up first if you&rsquo;d like them to know.
            </p>
            <ul className="mt-3 max-h-64 overflow-y-auto border border-border bg-bone" data-lenis-prevent>
              {data.ready.map((r) => (
                <li key={r.memberId} className="flex justify-between gap-4 border-b border-border px-3 py-1.5 last:border-b-0">
                  <span className="truncate text-graphite">{r.name}</span>
                  <span className="shrink-0 tabular-nums text-muted-foreground">
                    {change(r)} · from {date(r.plans[0]?.next ?? null)} · {r.card}
                  </span>
                </li>
              ))}
            </ul>
            <div className="mt-3 flex items-center gap-3">
              <Button type="button" variant="ink" size="sm" disabled={pending} onClick={moveAll}>
                {pending ? "Moving… (about 3 seconds each)" : `Move ${data.ready.length} members`}
              </Button>
              <button type="button" disabled={pending} onClick={() => setReviewAll(false)} className="text-sm text-muted-foreground underline underline-offset-2">
                Not now
              </button>
            </div>
          </div>
        )}
        <List
          rows={data.ready}
          empty="Nobody is waiting — everyone with a Club plan on Coworks is moved or needs a conversation."
          columns={["Coworks plan", "Pays now → after", "Next charge", "Card"]}
          cells={(r) => [`${r.plans[0]?.name ?? ""}${r.carries ? " · mailbox moves too" : ""}`, change(r), date(r.plans[0]?.next ?? null), r.card ?? "—"]}
          action={(r) =>
            !management ? null : results[r.memberId] ? (
              <span className={cn("text-[13px]", results[r.memberId].ok ? "text-graphite" : "text-geekdom-red")}>{results[r.memberId].ok ? "Moved" : "Didn't move"}</span>
            ) : confirming?.kind === "move" && confirming.id === r.memberId ? (
              <span className="flex items-center gap-2">
                <Button type="button" variant="ink" size="sm" disabled={pending || !act} onClick={() => moveOne(r.memberId)}>
                  {pending ? "Moving…" : "Move"}
                </Button>
                <button type="button" onClick={() => setConfirming(null)} className="text-[13px] text-muted-foreground underline underline-offset-2">
                  Cancel
                </button>
              </span>
            ) : (
              <button type="button" disabled={!act} onClick={() => setConfirming({ kind: "move", id: r.memberId })} className="relative z-10 text-sm text-graphite underline decoration-clay decoration-1 underline-offset-2 disabled:text-muted-foreground disabled:no-underline">
                Move…
              </button>
            )
          }
        />
        {Object.values(results).some((x) => !x.ok) && (
          <ul className="mt-3 flex flex-col gap-1 text-sm text-geekdom-red">
            {Object.entries(results)
              .filter(([, x]) => !x.ok)
              .map(([id, x]) => (
                <li key={id}>
                  {data.ready.find((r) => r.memberId === id)?.name ?? "A member"}: {x.message}
                </li>
              ))}
          </ul>
        )}
      </Section>

      {/* MOVED — when Club billing starts, and Undo until then. */}
      {data.moved.length > 0 && (
        <Section title="Moved" count={data.moved.length} note="Club billing starts on the date shown; their Coworks plan ends at the same moment.">
          <Table>
            <thead>
              <tr>
                <Th>Member</Th>
                <Th className="w-56">Club billing starts</Th>
                <Th className="w-48" align="right">
                  {""}
                </Th>
              </tr>
            </thead>
            <tbody>
              {data.moved.map((r) => (
                <Tr key={r.memberId}>
                  <Td>
                    <Link href={memberHref(r.memberId)} className="font-medium text-graphite hover:underline">
                      {r.name}
                    </Link>
                  </Td>
                  <Td>{r.undoable ? date(r.startsOn) : <Status kind="done">Started {date(r.startsOn)}</Status>}</Td>
                  <Td align="right">
                    {management && r.undoable && act && (
                      confirming?.kind === "undo" && confirming.id === r.memberId ? (
                        <span className="inline-flex items-center gap-2">
                          <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => undo(r.memberId)}>
                            {pending ? "Undoing…" : "Undo — keep Coworks"}
                          </Button>
                          <button type="button" onClick={() => setConfirming(null)} className="text-[13px] text-muted-foreground underline underline-offset-2">
                            Cancel
                          </button>
                        </span>
                      ) : (
                        <button type="button" onClick={() => setConfirming({ kind: "undo", id: r.memberId })} className="text-sm text-muted-foreground underline underline-offset-2 hover:text-graphite">
                          Undo…
                        </button>
                      )
                    )}
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        </Section>
      )}

      {/* NEEDS A CONVERSATION — each says why. Launch tasks links here. */}
      <div id="need-an-answer" className="-mb-10 scroll-mt-6" />
      <Section title="Need a conversation first" count={data.conversation.length} note="A Club plan on Coworks, but something to sort out before moving. Open the member to see their billing.">
        <List
          rows={data.conversation}
          empty="Nobody."
          columns={["Coworks plan", "Why"]}
          wide
          cells={(r) => [r.plans.map(planLine).join(" · "), r.why ?? ""]}
          action={(r) => <OpenLink id={r.memberId} />}
        />
      </Section>

      {/* NEEDS GEEKDOM'S DECISION — what they move to is a policy call. */}
      <Section
        title="Need Geekdom's decision"
        count={data.decision.length}
        note="Club members paying a different Coworks plan, like Community. Moving them to the Club changes what they pay — once Geekdom decides their plan, they become one-click moves."
      >
        <List
          rows={data.decision}
          empty="Nobody."
          columns={["What they pay Coworks", "Next charge"]}
          cells={(r) => [r.plans.map(planLine).join(" · "), date(r.plans[0]?.next ?? null)]}
          action={(r) => <OpenLink id={r.memberId} />}
        />
      </Section>

      {data.notInClub.people > 0 && (
        <p className="text-sm text-muted-foreground">
          {data.notInClub.people} {data.notInClub.people === 1 ? "person pays" : "people pay"} Coworks and {data.notInClub.people === 1 ? "isn't" : "aren't"} in the Club
          {management && ` (${usd(data.notInClub.monthlyCents)}/month)`} — they&rsquo;re not on this page; they apply to join.
        </p>
      )}
    </div>
  );
}

function Section({ title, count, note, actions, children }: { title: string; count: number; note: string; actions?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-base font-medium text-graphite">
            {title} <span className="tabular-nums text-muted-foreground">{count}</span>
          </h2>
          <p className="mt-0.5 max-w-2xl text-sm text-muted-foreground">{note}</p>
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {children}
    </section>
  );
}

function List({
  rows,
  empty,
  columns,
  cells,
  action,
  wide,
}: {
  rows: CoworksRow[];
  empty: string;
  columns: string[];
  cells: (r: CoworksRow) => React.ReactNode[];
  action: (r: CoworksRow) => React.ReactNode;
  wide?: boolean;
}) {
  if (!rows.length) return <p className={cn(ADMIN_LABEL, "font-normal text-muted-foreground")}>{empty}</p>;
  return (
    <Table>
      <thead>
        <tr>
          <Th className="w-56">Member</Th>
          {columns.map((c, i) => (
            <Th key={c} className={cn(i === 0 ? "" : wide ? "w-[55%] max-md:hidden" : "w-40 max-md:hidden")}>
              {c}
            </Th>
          ))}
          <Th className="w-36" align="right">
            {""}
          </Th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <Tr key={r.memberId}>
            <Td>
              <Link href={memberHref(r.memberId)} className="font-medium text-graphite hover:underline">
                {r.name}
              </Link>
            </Td>
            {cells(r).map((c, i) => (
              <Td key={i} className={cn(i > 0 && "max-md:hidden", i > 0 && "text-muted-foreground")}>
                {c}
              </Td>
            ))}
            <Td align="right">{action(r)}</Td>
          </Tr>
        ))}
      </tbody>
    </Table>
  );
}

function OpenLink({ id }: { id: string }) {
  return (
    <Link href={memberHref(id)} className="inline-flex items-center gap-1 text-sm text-graphite underline decoration-clay decoration-1 underline-offset-2">
      Open
      <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.8} />
    </Link>
  );
}
