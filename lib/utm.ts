/*
  WHERE A COMPANY CAME FROM — the utm_* tags on the link that brought them,
  kept for the visit (sessionStorage, this site only) because they rarely
  fill the form on the page they landed on. Read once, when the Team &
  Enterprise form is sent. Nothing is stored unless a link carried tags.
*/
export const UTM_KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content"] as const;
const STORE = "gk_utm";

export function captureUtm(): void {
  try {
    const q = new URLSearchParams(window.location.search);
    const found = Object.fromEntries(UTM_KEYS.flatMap((k) => (q.get(k) ? [[k, q.get(k)!.slice(0, 200)]] : [])));
    if (Object.keys(found).length) window.sessionStorage.setItem(STORE, JSON.stringify(found));
  } catch {
    /* storage blocked — the form works without it */
  }
}

export function readUtm(): Record<string, string> {
  try {
    const v: unknown = JSON.parse(window.sessionStorage.getItem(STORE) ?? "{}");
    return v && typeof v === "object" ? (v as Record<string, string>) : {};
  } catch {
    return {};
  }
}
