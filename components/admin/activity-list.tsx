"use client";

import * as React from "react";
import { Search, X } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ActivityEntry } from "@/lib/admin/activity";
import { ADMIN_LABEL, RowLink, Table, Td, Th, Tr } from "@/components/admin/admin-ui";
import { Combobox } from "@/components/ui/combobox";
import { Input } from "@/components/ui/field";

/*
  THE ACTIVITY LOG (/portal/admin/activity). Members' pattern: one row of
  search and dropdowns over one table. It was fifteen filter buttons in
  rows of their own, the only page in the admin that filtered that way.

  The page hands over the newest changes once and the browser filters them.
  `?area=` follows the dropdown, so a filtered log can be linked and
  reloaded. Times are Central, like every other time in the admin.
*/

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "America/Chicago",
  });

export function ActivityLog({
  entries,
  areas,
  initialArea,
  limit,
}: {
  entries: ActivityEntry[];
  /** Every area, in the sidebar's order, with or without entries. */
  areas: { value: string; label: string }[];
  initialArea: string;
  /** How many changes the page reads at most. */
  limit: number;
}) {
  const [query, setQuery] = React.useState("");
  const [area, setArea] = React.useState(initialArea);
  const [person, setPerson] = React.useState("all");

  React.useEffect(() => {
    const url = new URL(window.location.href);
    if (area === "all") url.searchParams.delete("area");
    else url.searchParams.set("area", area);
    window.history.replaceState(window.history.state, "", url);
  }, [area]);

  const areaLabel = React.useMemo(() => new Map(areas.map((a) => [a.value, a.label])), [areas]);
  const people = React.useMemo(() => [...new Set(entries.map((e) => e.actor))].sort((a, b) => a.localeCompare(b)), [entries]);

  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const shown = entries.filter((e) => {
    if (area !== "all" && e.area !== area) return false;
    if (person !== "all" && e.actor !== person) return false;
    const text = `${e.actor} ${e.action} ${e.label} ${areaLabel.get(e.area) ?? ""}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
  const filtering = words.length > 0 || area !== "all" || person !== "all";
  const all = entries.length >= limit ? `Latest ${limit} changes` : `${entries.length} ${entries.length === 1 ? "change" : "changes"}`;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
        <div className="relative min-w-0 flex-1">
          <Search aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" strokeWidth={1.7} />
          <label htmlFor="activity-search" className="sr-only">
            Search the activity log
          </label>
          <Input
            id="activity-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by person or what changed"
            className="pl-10 pr-10 [&::-webkit-search-cancel-button]:hidden"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center text-muted-foreground hover:text-graphite"
            >
              <X className="h-4 w-4" strokeWidth={1.7} />
            </button>
          )}
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex">
          <Combobox name="area-filter" label="Filter by section" className="sm:w-52" options={[{ value: "all", label: "All sections" }, ...areas]} value={area} onChange={setArea} />
          <Combobox
            name="person-filter"
            label="Filter by person"
            className="sm:w-52"
            options={[{ value: "all", label: "Everyone" }, ...people.map((p) => ({ value: p, label: p }))]}
            value={person}
            onChange={setPerson}
          />
        </div>
      </div>

      <p aria-live="polite" className={cn(ADMIN_LABEL, "text-muted-foreground")}>
        {filtering ? `${shown.length} of the ${all.charAt(0).toLowerCase()}${all.slice(1)}` : all}
      </p>

      {shown.length === 0 ? (
        <p className="border border-dashed border-border bg-bone-light px-6 py-12 text-sm text-muted-foreground">
          {entries.length === 0
            ? "Nothing yet. Changes made in the admin show here, with who made them."
            : area !== "all" && person === "all" && !words.length
              ? `Nothing in ${areaLabel.get(area)} yet. Changes made there show here, with who made them.`
              : "No changes match. Clear the search or change the filters."}
        </p>
      ) : (
        <Table>
          <thead>
            <tr>
              <Th className="hidden w-40 md:table-cell">When</Th>
              <Th className="hidden w-44 md:table-cell">Who</Th>
              <Th>Change</Th>
              <Th className="hidden w-44 lg:table-cell">Section</Th>
            </tr>
          </thead>
          <tbody>
            {shown.map((e) => (
              <Tr key={e.id}>
                <Td className="hidden tabular-nums text-muted-foreground md:table-cell">{when(e.at)}</Td>
                <Td className="hidden md:table-cell">{e.actor}</Td>
                {/* On a phone the row is this one cell: the change, then who and when. */}
                <Td className="max-md:py-2.5 max-md:whitespace-normal">
                  <span className="block text-muted-foreground first-letter:uppercase md:inline-block md:max-w-full md:truncate md:align-middle" title={`${e.action} ${e.label}`}>
                    {e.action} {e.href ? <RowLink href={e.href}>{e.label}</RowLink> : <span className="font-medium text-graphite">{e.label}</span>}
                  </span>
                  <span className="mt-0.5 block text-[13px] text-muted-foreground md:hidden">
                    {e.actor} · {when(e.at)}
                  </span>
                </Td>
                <Td className="hidden text-muted-foreground lg:table-cell">{areaLabel.get(e.area) ?? ""}</Td>
              </Tr>
            ))}
          </tbody>
        </Table>
      )}
    </div>
  );
}
