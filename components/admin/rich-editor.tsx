"use client";

import * as React from "react";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Placeholder } from "@tiptap/extensions";
import { Bold, Heading, Link2, List, ListOrdered, Unlink } from "lucide-react";
import { cleanDoc, safeHref } from "@/lib/field-notes/schemas";
import type { RichDoc } from "@/lib/field-notes/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { cn } from "@/lib/utils";

/*
  THE ADMIN'S RICH-TEXT EDITOR — the research write-up's, shared (December
  2026) so the Terms of Membership use the same one. Field Notes' allowlist
  (cleanDoc): section headings, bold, bulleted and numbered lists, links.
  No italics (they're Fraunces in this brand, and the admin doesn't load it),
  no underline, no colors. Staff can paste from Word or Google Docs; only the
  allowlist is kept. Stored and rendered as JSON, never HTML.
*/

function Tool({ label, active, onClick, children }: { label: string; active?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onMouseDown={(e) => e.preventDefault()} // keep the selection in the editor
      onClick={onClick}
      aria-label={label}
      aria-pressed={active}
      title={label}
      className={cn(
        "flex h-8 w-8 items-center justify-center border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-clay",
        active ? "border-graphite bg-graphite text-bone" : "border-border bg-bone text-graphite hover:border-graphite",
      )}
    >
      {children}
    </button>
  );
}

export function RichEditor({
  doc,
  onChange,
  label,
  placeholder,
  linkPlaceholder = "https://…",
  headingLevel = 3,
  className,
}: {
  /** The starting text: a stored doc, or HTML to start from (the Terms' built-in text). Read once, on mount. */
  doc: RichDoc | string;
  onChange: (d: RichDoc) => void;
  /** The editor's accessible name. */
  label: string;
  placeholder: string;
  linkPlaceholder?: string;
  /** Research write-ups use h3 sub-sections; the Terms use h2 sections (each opens a section on /terms). */
  headingLevel?: 2 | 3;
  className?: string;
}) {
  const linkId = React.useId();
  const [linking, setLinking] = React.useState(false);
  const [href, setHref] = React.useState("");
  const [linkError, setLinkError] = React.useState<string | null>(null);
  const onChangeRef = React.useRef(onChange);
  React.useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        heading: { levels: [headingLevel] },
        italic: false, // italics are Fraunces in this brand, and the admin doesn't load it
        code: false,
        codeBlock: false,
        strike: false,
        underline: false,
        horizontalRule: false,
        link: {
          openOnClick: false,
          autolink: true,
          defaultProtocol: "https",
          isAllowedUri: (url) => safeHref(url) !== null,
        },
      }),
      Placeholder.configure({
        placeholder,
      }),
    ],
    content: doc,
    editorProps: { attributes: { "aria-label": label } },
    onUpdate: ({ editor: e }) => onChangeRef.current(cleanDoc(e.getJSON())),
  });

  const state = useEditorState({
    editor,
    selector: ({ editor: e }) =>
      e
        ? {
            heading: e.isActive("heading"),
            bold: e.isActive("bold"),
            bullet: e.isActive("bulletList"),
            ordered: e.isActive("orderedList"),
            link: e.isActive("link"),
            href: (e.getAttributes("link").href as string | undefined) ?? "",
          }
        : null,
  });

  function applyLink() {
    if (!editor) return;
    const raw = href.trim();
    const clean = safeHref(raw && !/^(https?:|mailto:|\/)/i.test(raw) ? `https://${raw}` : raw);
    if (!clean) {
      setLinkError("Use a full web address (https://…) or an email (mailto:…).");
      return;
    }
    const chain = editor.chain().focus().extendMarkRange("link");
    if (editor.state.selection.empty && !state?.link) {
      chain.insertContent({ type: "text", text: clean, marks: [{ type: "link", attrs: { href: clean } }] }).run();
    } else {
      chain.setLink({ href: clean }).run();
    }
    setLinking(false);
  }

  return (
    <div className="flex flex-col gap-2">
      <div role="toolbar" aria-label="Text formatting" className="flex flex-wrap items-center gap-1">
        <Tool label="Section heading" active={state?.heading} onClick={() => editor?.chain().focus().toggleHeading({ level: headingLevel }).run()}>
          <Heading className="h-4 w-4" strokeWidth={1.8} />
        </Tool>
        <Tool label="Bold" active={state?.bold} onClick={() => editor?.chain().focus().toggleBold().run()}>
          <Bold className="h-4 w-4" strokeWidth={1.8} />
        </Tool>
        <span aria-hidden="true" className="mx-1 h-5 w-px bg-border" />
        <Tool label="Bulleted list" active={state?.bullet} onClick={() => editor?.chain().focus().toggleBulletList().run()}>
          <List className="h-4 w-4" strokeWidth={1.8} />
        </Tool>
        <Tool label="Numbered list" active={state?.ordered} onClick={() => editor?.chain().focus().toggleOrderedList().run()}>
          <ListOrdered className="h-4 w-4" strokeWidth={1.8} />
        </Tool>
        <span aria-hidden="true" className="mx-1 h-5 w-px bg-border" />
        <Tool
          label={state?.link ? "Edit link" : "Add link"}
          active={state?.link || linking}
          onClick={() => {
            setHref(state?.href ?? "");
            setLinkError(null);
            setLinking(true);
          }}
        >
          <Link2 className="h-4 w-4" strokeWidth={1.8} />
        </Tool>
        {state?.link && (
          <Tool label="Remove link" onClick={() => editor?.chain().focus().extendMarkRange("link").unsetLink().run()}>
            <Unlink className="h-4 w-4" strokeWidth={1.8} />
          </Tool>
        )}
      </div>

      {linking && (
        <div className="flex flex-col gap-2 border border-border bg-bone p-3">
          <label htmlFor={linkId} className="text-sm font-medium text-graphite">
            Link address
          </label>
          <div className="flex gap-2">
            <Input
              id={linkId}
              value={href}
              onChange={(e) => setHref(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  applyLink();
                }
                if (e.key === "Escape") setLinking(false);
              }}
              placeholder={linkPlaceholder}
              autoFocus
            />
            <Button type="button" variant="ink" size="sm" onClick={applyLink}>
              Apply
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => setLinking(false)}>
              Cancel
            </Button>
          </div>
          {linkError && (
            <p role="alert" className="text-sm text-geekdom-red">
              {linkError}
            </p>
          )}
        </div>
      )}

      <div className={cn("note-rich border border-border bg-bone px-3 py-2.5 focus-within:border-graphite", className)}>
        <EditorContent editor={editor} />
      </div>
    </div>
  );
}
