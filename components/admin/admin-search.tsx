"use client";

import * as React from "react";
import { Search, X } from "lucide-react";
import { ADMIN_LABEL, ApplicationStatusLabel, InquiryStatusLabel, MemberStatusLabel, RowLink, Table, Td, Tr } from "@/components/admin/admin-ui";
import { cn } from "@/lib/utils";
import type { ApplicationStatus, MemberStatus } from "@/lib/firebase/collections";
import type { RequestStatus } from "@/lib/inquiries";

/*
  ADMIN SEARCH, AS YOU TYPE (Jesse: "I don't see any real time results").
  The page hands over its lists once, slimmed to what's searched and
  shown (app/portal/admin/search/page.tsx); filtering is instant in the
  browser, like the directory and Members. `?q=` follows the box with
  replaceState, so a search can be linked and reloaded without a history
  entry per letter.
*/

export interface SearchRow {
  id: string;
  name: string;
  email: string;
  /** Searched too, not shown: company, city, a page's keywords. */
  extra: string;
  /** Digits only, so "210-555" finds "(210) 555-0123". */
  phone?: string;
  href: string;
  /** The third column: joined, applied, or the request kind. */
  meta: string;
  status: { kind: "member"; value: MemberStatus } | { kind: "application"; value: ApplicationStatus } | { kind: "request"; value: RequestStatus } | null;
}

const LIMIT = 15;

/** The groups, in the order they show. */
export interface SearchGroup {
  title: string;
  rows: SearchRow[];
}

export function AdminSearch({ initial, groups: all }: { initial: string; groups: SearchGroup[] }) {
  const [q, setQ] = React.useState(initial);
  const needle = q.trim().toLowerCase();

  React.useEffect(() => {
    const url = new URL(window.location.href);
    if (needle) url.searchParams.set("q", q.trim());
    else url.searchParams.delete("q");
    window.history.replaceState(window.history.state, "", url);
  }, [q, needle]);

  // EVERY WORD, ANYWHERE: "ruiz acme" finds Dana Ruiz of Acme. A phone number
  // matches on its digits, however either side typed it.
  const words = needle.split(/\s+/).filter(Boolean);
  const digits = /^[\d\s().+-]+$/.test(needle) ? needle.replace(/\D/g, "") : "";
  const match = (r: SearchRow) => {
    if (digits.length >= 4 && r.phone?.includes(digits)) return true;
    const text = `${r.name} ${r.email} ${r.extra}`.toLowerCase();
    return words.every((w) => text.includes(w));
  };
  const groups = needle.length >= 2 ? all.map((g) => [g.title, g.rows.filter(match)] as const) : [];
  const total = groups.reduce((n, [, rows]) => n + rows.length, 0);

  return (
    <div>
      <div className="relative max-w-2xl" role="search">
        <Search aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" strokeWidth={1.7} />
        <label htmlFor="admin-search" className="sr-only">
          Search the admin
        </label>
        <input
          id="admin-search"
          type="search"
          value={q}
          autoFocus
          autoComplete="off"
          onChange={(e) => setQ(e.target.value)}
          placeholder="A person, company, phone number or page — press / anywhere in the admin"
          className="h-11 w-full border border-border bg-bone-light pl-10 pr-10 text-base text-graphite placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-clay [&::-webkit-search-cancel-button]:hidden"
        />
        {q && (
          <button type="button" onClick={() => setQ("")} aria-label="Clear search" className="absolute right-2 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center text-muted-foreground hover:text-graphite">
            <X className="h-4 w-4" strokeWidth={1.7} />
          </button>
        )}
      </div>

      {/* Announced as results change, for screen readers. */}
      <p role="status" className="mt-6 text-sm text-muted-foreground">
        {needle.length === 0
          ? "People, teams, applications, requests, events, Field Notes, and every page of the admin."
          : needle.length < 2
            ? "Keep typing — two letters or more."
            : total === 0
              ? `Nothing matches “${q.trim()}”. Try fewer words, or part of a name.`
              : `${total} ${total === 1 ? "match" : "matches"}`}
      </p>

      {groups.map(([title, rows]) =>
        rows.length === 0 ? null : (
          <section key={title} className="mt-6">
            <h2 className={cn(ADMIN_LABEL, "mb-2 text-graphite")}>
              {title} <span className="ml-1 tabular-nums font-normal text-muted-foreground">{rows.length > LIMIT ? `${LIMIT} of ${rows.length}` : rows.length}</span>
            </h2>
            <Table>
              <tbody>
                {rows.slice(0, LIMIT).map((r) => (
                  <Tr key={r.id}>
                    <Td className="font-medium">
                      <RowLink href={r.href}>{r.name}</RowLink>
                    </Td>
                    <Td className="hidden text-muted-foreground md:table-cell">{r.email}</Td>
                    <Td className="hidden text-muted-foreground lg:table-cell">{r.meta}</Td>
                    <Td align="right">
                      {!r.status ? null : r.status.kind === "member" ? (
                        <MemberStatusLabel status={r.status.value} />
                      ) : r.status.kind === "application" ? (
                        <ApplicationStatusLabel status={r.status.value} />
                      ) : (
                        <InquiryStatusLabel status={r.status.value} />
                      )}
                    </Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          </section>
        ),
      )}
    </div>
  );
}

