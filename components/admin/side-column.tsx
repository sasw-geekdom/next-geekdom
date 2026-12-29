"use client";

import * as React from "react";

/**
 * THE REVIEW PAGE'S SIDE COLUMN: scrolls on its own, and always ENDS inside
 * the window, so the `pinned` card under it (an open application's next step)
 * is in view from the first moment. The card has its own space below the part
 * that scrolls; floating over it, it hid the line being typed. In a window too
 * short for both, the whole column scrolls. On a phone it's one flow: the
 * write-up, the pinned card, then the rest. CSS alone can't do that: the column
 * starts under the page header and rises as the page scrolls, so a fixed
 * height is either cut off at the top of the page or short further down.
 * The class is the height before this runs, and without JavaScript.
 */
export function SideColumn({ first, pinned, children }: { first?: React.ReactNode; pinned?: React.ReactNode; children: React.ReactNode }) {
  const ref = React.useRef<HTMLElement>(null);

  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      const top = Math.max(24, el.getBoundingClientRect().top);
      el.style.setProperty("--side-h", `${Math.round(window.innerHeight - top - 24)}px`);
    };
    fit();
    window.addEventListener("scroll", fit, { passive: true });
    window.addEventListener("resize", fit);
    return () => {
      window.removeEventListener("scroll", fit);
      window.removeEventListener("resize", fit);
    };
  }, []);

  return (
    <aside
      ref={ref}
      data-lenis-prevent
      className="flex flex-col gap-6 lg:sticky lg:top-6 lg:max-h-[var(--side-h,calc(100dvh-12rem))] lg:self-start lg:overflow-y-auto lg:overscroll-contain"
    >
      {pinned ? (
        <>
          <div className="contents lg:flex lg:min-h-64 lg:flex-1 lg:flex-col lg:gap-6 lg:overflow-y-auto lg:overscroll-contain">
            {first}
            <div className="order-2 flex flex-col gap-6">{children}</div>
          </div>
          <div className="order-1 lg:shrink-0">{pinned}</div>
        </>
      ) : (
        children
      )}
    </aside>
  );
}
