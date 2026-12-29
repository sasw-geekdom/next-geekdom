"use client";

import * as React from "react";

/**
 * A slow read (Stripe) handed down from the server as a promise: `undefined`
 * until the first answer, then the latest one, KEPT while a refresh reads
 * again.
 *
 * Not React's use(): on a refresh React holds the whole update back until
 * every promise already on screen has settled again, so one slow Stripe read
 * would hold back a saved note.
 */
export function useSettled<T>(promise: Promise<T> | undefined): T | undefined {
  const [value, setValue] = React.useState<T | undefined>(undefined);
  React.useEffect(() => {
    if (!promise) return;
    let live = true;
    promise.then(
      (v) => live && setValue(v),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [promise]);
  return value;
}
