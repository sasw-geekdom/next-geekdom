import * as React from "react";
import { LegalSection } from "@/components/site/legal-page";
import { RichText } from "@/components/field-notes/rich-text";
import type { RichDoc, RichNode } from "@/lib/field-notes/types";

/*
  THE TERMS OF MEMBERSHIP, AS PUBLISHED FROM THE ADMIN (lib/terms-server.ts)
  — rendered from the stored JSON, never HTML, in /terms's own legal-page
  shape: each heading opens a LegalSection, and the prose under it reads in
  the same narrow measure. Text before the first heading sits on its own.
  Shared by /terms and the member portal's "our terms have changed" page.
*/

const PROSE =
  "flex flex-col gap-4 [&_ul]:flex [&_ul]:list-disc [&_ul]:flex-col [&_ul]:gap-2 [&_ul]:pl-5 [&_ul]:marker:text-rule [&_ol]:flex [&_ol]:list-decimal [&_ol]:flex-col [&_ol]:gap-2 [&_ol]:pl-5 [&_strong]:font-medium [&_strong]:text-graphite";

const textOf = (n: RichNode): string => (n.type === "text" ? (n.text ?? "") : (n.content ?? []).map(textOf).join(""));

/** Split a doc into [heading, body] groups at its headings. */
export function termsSections(doc: RichDoc): { heading: string | null; nodes: RichNode[] }[] {
  const out: { heading: string | null; nodes: RichNode[] }[] = [];
  for (const n of doc.content) {
    if (n.type === "heading") out.push({ heading: textOf(n).trim() || "Untitled section", nodes: [] });
    else if (out.length) out[out.length - 1].nodes.push(n);
    else out.push({ heading: null, nodes: [n] });
  }
  return out.filter((s) => s.heading || s.nodes.some((n) => textOf(n).trim()));
}

export function TermsText({ doc }: { doc: RichDoc }) {
  return (
    <>
      {termsSections(doc).map((s, i) =>
        s.heading ? (
          <LegalSection key={i} heading={s.heading}>
            <div className={PROSE}>
              <RichText doc={{ type: "doc", content: s.nodes }} />
            </div>
          </LegalSection>
        ) : (
          <div key={i} className={`max-w-[34rem] leading-relaxed text-muted-foreground ${PROSE}`}>
            <RichText doc={{ type: "doc", content: s.nodes }} />
          </div>
        ),
      )}
    </>
  );
}
