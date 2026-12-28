"use client";

import * as React from "react";
import { captureUtm } from "@/lib/utm";

/** Keeps a campaign link's utm_* tags for the visit (lib/utm.ts). Renders nothing. */
export function UtmCapture() {
  React.useEffect(captureUtm, []);
  return null;
}
