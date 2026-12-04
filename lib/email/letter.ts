/*
  A MEMBER EMAIL'S BODY, FROM WHAT STAFF WROTE (Settings → Emails → New
  email). The admin rich-text allowlist (cleanDoc — paragraphs, headings,
  lists, bold, italic, links) rendered as email HTML with inline styles;
  `{first name}` filled per person. Never HTML from the browser: the doc is
  re-cleaned and every text run escaped here.

  PURE: the composer previews with it and the server sends with it, so the
  preview is the email.
*/

import { cleanDoc } from "@/lib/field-notes/schemas";
import type { RichDoc, RichNode } from "@/lib/field-notes/types";
import { escapeHtml } from "@/lib/email/templates";
import { blankLetter, brandedLetter, button, h2, htmlToText, link, p } from "@/lib/email/member-templates";

export interface Letter {
  subject: string;
  preheader: string;
  look: "branded" | "plain";
  /** The rich-text doc, as stored (a JSON string) or parsed. */
  body: RichDoc | string;
  button: { label: string; href: string } | null;
}

const SANS = "Rubik, Helvetica, Arial, sans-serif";
const GRAPHITE = "#1B1B1B";

export const MERGE_FIELDS = ["first name"] as const;

function fillText(text: string, firstName: string): string {
  return text.replace(/\{\s*first name\s*\}/gi, firstName);
}

function inline(nodes: RichNode[] | undefined, firstName: string): string {
  return (nodes ?? [])
    .map((n) => {
      if (n.type === "hardBreak") return "<br>";
      if (n.type !== "text") return inline(n.content, firstName);
      let out = escapeHtml(fillText(n.text ?? "", firstName));
      for (const m of n.marks ?? []) {
        if (m.type === "bold") out = `<strong style="font-weight:500;">${out}</strong>`;
        if (m.type === "italic") out = `<em>${out}</em>`;
        if (m.type === "link") out = link(escapeHtml(m.attrs.href), out);
      }
      return out;
    })
    .join("");
}

function block(n: RichNode, firstName: string): string {
  switch (n.type) {
    case "paragraph":
      return p(inline(n.content, firstName));
    case "heading":
      return h2(inline(n.content, firstName));
    case "bulletList":
    case "orderedList": {
      const tag = n.type === "bulletList" ? "ul" : "ol";
      const items = (n.content ?? [])
        .map((li) => `<li style="margin:0 0 6px;">${(li.content ?? []).map((c) => inline(c.content, firstName)).join("<br>")}</li>`)
        .join("");
      return `<${tag} style="margin:0 0 16px;padding-left:22px;font-family:${SANS};font-size:16px;line-height:1.6;color:${GRAPHITE};">${items}</${tag}>`;
    }
    case "blockquote":
      return `<blockquote style="margin:0 0 16px;padding-left:16px;border-left:2px solid #C8623D;">${(n.content ?? []).map((c) => block(c, firstName)).join("")}</blockquote>`;
    default:
      return n.content ? n.content.map((c) => block(c, firstName)).join("") : "";
  }
}

export function parseBody(body: RichDoc | string): RichDoc {
  if (typeof body !== "string") return cleanDoc(body);
  try {
    return cleanDoc(JSON.parse(body));
  } catch {
    return cleanDoc(null);
  }
}

/** Only https, mailto or a path on this site — the same rule as the rich text's links. */
export function safeButtonHref(href: string): string | null {
  const v = href.trim();
  if (/^https:\/\/[^\s]+$/i.test(v) || /^mailto:[^\s]+$/i.test(v)) return v;
  return null;
}

/** The email one person receives. `unsubscribe` is their link (null in a preview with no person). */
export function renderLetter(l: Letter, person: { name: string } | null, unsubscribe: string | null): { subject: string; preheader: string; html: string; text: string } {
  const firstName = person ? person.name.trim().split(/\s+/)[0] || "there" : "Dana";
  const doc = parseBody(l.body);
  const href = l.button ? safeButtonHref(l.button.href) : null;
  const body = doc.content.map((n) => block(n, firstName)).join("") + (l.button && href && l.button.label.trim() ? button(escapeHtml(href), escapeHtml(fillText(l.button.label.trim(), firstName))) : "");
  const subject = fillText(l.subject, firstName);
  const preheader = fillText(l.preheader, firstName);
  const html = l.look === "plain" ? blankLetter(preheader, body, unsubscribe) : brandedLetter(preheader, body, unsubscribe);
  const text = `${htmlToText(body)}${unsubscribe ? `\n\n—\nUnsubscribe from Club announcements: ${unsubscribe}` : ""}`;
  return { subject, preheader, html, text };
}

/** Is there anything in the body? */
export function bodyIsEmpty(body: RichDoc | string): boolean {
  const walk = (n: RichNode): string => (n.type === "text" ? (n.text ?? "") : (n.content ?? []).map(walk).join(""));
  return !parseBody(body).content.map(walk).join("").trim();
}
