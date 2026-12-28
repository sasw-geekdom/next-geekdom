"use client";

import * as React from "react";
import { X } from "lucide-react";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { cn } from "@/lib/utils";
import { HEADING, MONO } from "@/components/site/section";

/*
  A RIGHT-HAND SLIDE-OUT PANEL for admin editing — the pattern next-sasw's
  admin uses (components/ui/drawer.tsx there), rebuilt without its library.

  NATIVE <dialog>, NOT A FIXED DIV. `showModal()` puts the panel in the top
  layer, so no ancestor's transform can trap it — and every revealed block on
  this site IS a transform's stacking context (AGENTS.md, Scroll motion). It
  also gives focus containment, Escape and `inert` on the page behind it for
  free, which a div would need a focus-trap dependency for.

  CSS MOTION, NOT `motion`. next-sasw animates with motion/react; this repo
  keeps that library to /since-2011 and does everything else in CSS. The
  slide and the backdrop fade are transitions in globals.css (`.drawer`),
  using `@starting-style` for the entrance and `allow-discrete` so the exit
  plays before the dialog leaves the top layer. A browser without those
  still opens and closes the panel — instantly.

  Brand: Bone panel, a Graphite hairline on its leading edge, square corners,
  a sticky footer for the actions so Save never scrolls out of reach.
  FOOTER ORDER: actions sit on the RIGHT, Cancel then the main button last
  (in the markup too, so Tab follows the screen). Anything else — a note,
  Delete, previous/next — goes first with `mr-auto`, on the left.

  UNSAVED WORK IS NEVER LOST BY A STRAY CLICK (December 2026): the X, Escape
  and a click outside ask first when something changed. Pass `draft`, the
  form's state (compared with what it was when the panel opened), or
  `unsaved` when the caller already knows. A footer's Cancel closes at once:
  pressing it is the decision.
*/
export function Drawer({
  open,
  onClose,
  eyebrow,
  title,
  description,
  footer,
  draft,
  unsaved,
  children,
  className,
}: {
  open: boolean;
  onClose: () => void;
  eyebrow?: string;
  title: React.ReactNode;
  /** One line under the title (the admin's member record: email · status). Optional. */
  description?: React.ReactNode;
  /** Pinned under the scrolling body — the form's Save and Cancel. */
  footer?: React.ReactNode;
  /** The form's state: closing asks first once it differs from how it opened. */
  draft?: unknown;
  /** Instead of `draft`: there are unsaved changes right now. */
  unsaved?: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  const ref = React.useRef<HTMLDialogElement>(null);
  const titleId = React.useId();
  const [asking, setAsking] = React.useState(false);
  // Opened or closed from outside (a save finishing): the question goes with it.
  const [wasOpen, setWasOpen] = React.useState(open);
  if (wasOpen !== open) {
    setWasOpen(open);
    setAsking(false);
  }
  const latest = React.useRef(draft);
  const opened = React.useRef<string | undefined>(undefined);
  React.useEffect(() => {
    latest.current = draft;
  });
  const requestClose = () => {
    if (unsaved ?? JSON.stringify(draft) !== opened.current) setAsking(true);
    else onClose();
  };

  React.useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open) opened.current = JSON.stringify(latest.current);
    if (open && !dialog.open) {
      dialog.showModal();
      // showModal() moves focus to the first focusable element (the close
      // button), overriding React's `autoFocus`. Mark the field that should
      // take the cursor with `data-autofocus` instead.
      dialog.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    }
    if (!open && dialog.open) dialog.close();
  }, [open]);

  // The page behind shouldn't scroll under the panel.
  React.useEffect(() => {
    if (!open) return;
    const root = document.documentElement;
    const previous = root.style.overflow;
    root.style.overflow = "hidden";
    return () => {
      root.style.overflow = previous;
    };
  }, [open]);

  return (
    <>
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      // On the public site Lenis glides the page; inside a modal it must leave
      // the panel's own scroll alone (the inquiry forms open here).
      data-lenis-prevent=""
      // Escape fires `cancel`; route it through onClose so the parent owns
      // the state instead of the dialog closing itself behind React's back.
      onCancel={(e) => {
        // Only the dialog's OWN cancel (Escape). A file input's `cancel` —
        // the person closed the file picker without choosing — bubbles up to
        // here too, and used to close the whole drawer.
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
        requestClose();
      }}
      // A click on the dialog element itself (not its panel) is the backdrop.
      onClick={(e) => {
        if (e.target === e.currentTarget) requestClose();
      }}
      className={cn(
        "drawer fixed inset-y-0 right-0 left-auto m-0 h-dvh max-h-none w-full max-w-xl border-0 border-l border-graphite bg-bone p-0 text-graphite",
        className,
      )}
    >
      <div className="flex h-full flex-col">
        <header className="flex items-start justify-between gap-4 border-b border-border px-6 py-5 sm:px-8">
          <div>
            {eyebrow && <p className={cn(MONO.label, "text-muted-foreground")}>{eyebrow}</p>}
            <h2 id={titleId} className={cn(HEADING.subhead, eyebrow && "mt-1.5")}>
              {title}
            </h2>
            {description && <div className="mt-1 text-sm text-muted-foreground">{description}</div>}
          </div>
          <button
            type="button"
            onClick={requestClose}
            aria-label="Close"
            className="-mr-2 inline-flex h-10 w-10 shrink-0 items-center justify-center text-muted-foreground transition-colors hover:text-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-clay"
          >
            <X className="h-5 w-5" strokeWidth={1.6} />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto px-6 py-6 sm:px-8">{children}</div>

        {footer && (
          <footer className="flex flex-wrap items-center justify-end gap-3 border-t border-border bg-bone-light px-6 py-4 sm:px-8">
            {footer}
          </footer>
        )}
      </div>
    </dialog>
    <ConfirmDialog
      open={asking && open}
      title="Close without saving?"
      confirmLabel="Discard changes"
      keepLabel="Keep editing"
      onConfirm={() => {
        setAsking(false);
        onClose();
      }}
      onClose={() => setAsking(false)}
    >
      Your changes here haven&rsquo;t been saved.
    </ConfirmDialog>
    </>
  );
}
