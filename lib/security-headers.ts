// SECURITY HEADERS on every response (December 2026, from the next-angels
// review — the site sent none, so any page, the admin included, could be put
// inside someone else's frame and clicked through: clickjacking).
//
// No "server-only": next.config.ts imports this at build time.
//
// The Content-Security-Policy lists what the browser actually loads here.
// A new outside service that runs in the browser needs a line below, or it
// is blocked — the console says "Refused to … because it violates the
// Content Security Policy":
// - Stripe's card form (js.stripe.com — the Payment Element's script and
//   frames), 3-D Secure (hooks.stripe.com), its API, and Checkout as a
//   form destination.
// - Firebase Auth: identitytoolkit / securetoken, apis.google.com (the
//   Google sign-in popup) and the auth domain's iframe.
// - Vercel Blob: Field Notes upload from the browser (vercel.com/api/blob)
//   and play their videos from the store; images come from it too.
// - Field Notes and /studio videos: YouTube (nocookie) and Vimeo players,
//   loaded only when someone presses play.
// - Images: any https source — logos, photos and portraits are URLs.
// - Google Fonts: Stripe's card form loads Rubik from fonts.googleapis.com
//   (fetched from THIS page — billing-live.tsx's FONTS), and the admin's
//   email previews load the emails' own Rubik stylesheet.
// - BotID and Vercel Analytics are served from this origin; the Vercel
//   toolbar on previews only.
// script-src keeps 'unsafe-inline' for Next.js's inline bootstrap scripts
// (a per-request nonce would make every page dynamic, and the public pages
// are static). No Cross-Origin-Opener-Policy: the Google popup needs its
// opener. The admin's email previews are srcdoc frames, which inherit this
// policy — inline styles and https images, both allowed.
//
// One violation is EXPECTED and harmless: zod tests `Function("")` once, in a
// try/catch, to see whether it may compile its checks, and falls back to its
// plain mode when this policy says no. The console shows "script-src ←
// eval" on pages with forms; nothing is broken. Don't add 'unsafe-eval'.
// No upgrade-insecure-requests: Vercel already forces https, every URL here
// is https, and on a local `next start` (http) it broke redirects.

const dev = process.env.NODE_ENV === "development";
const preview = process.env.VERCEL_ENV === "preview";
const authDomain = process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN?.trim();

const onPreview = (...sources: string[]) => (preview ? sources : []);

const policy: Record<string, string[]> = {
  "default-src": ["'self'"],
  "script-src": [
    "'self'",
    "'unsafe-inline'",
    // React's dev tooling evaluates code; never in a build.
    ...(dev ? ["'unsafe-eval'"] : []),
    "https://js.stripe.com",
    "https://*.js.stripe.com",
    "https://apis.google.com",
    ...onPreview("https://vercel.live"),
  ],
  "connect-src": [
    "'self'",
    "https://api.stripe.com",
    "https://*.stripe.com",
    "https://m.stripe.network",
    "https://identitytoolkit.googleapis.com",
    "https://securetoken.googleapis.com",
    "https://www.googleapis.com",
    "https://apis.google.com",
    "https://fonts.googleapis.com",
    "https://vercel.com",
    "https://*.blob.vercel-storage.com",
    ...onPreview("https://vercel.live", "wss://ws-us3.pusher.com"),
  ],
  "frame-src": [
    "https://js.stripe.com",
    "https://*.js.stripe.com",
    "https://hooks.stripe.com",
    authDomain ? `https://${authDomain}` : "https://*.firebaseapp.com",
    "https://www.youtube-nocookie.com",
    "https://player.vimeo.com",
    ...onPreview("https://vercel.live"),
  ],
  "img-src": ["'self'", "data:", "blob:", "https:"],
  "media-src": ["'self'", "blob:", "https://*.blob.vercel-storage.com"],
  "style-src": ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com", ...onPreview("https://vercel.live")],
  "font-src": ["'self'", "data:", "https://fonts.gstatic.com", ...onPreview("https://vercel.live", "https://assets.vercel.com")],
  "object-src": ["'none'"],
  "base-uri": ["'self'"],
  "form-action": ["'self'", "https://checkout.stripe.com"],
  // Nobody may frame this site — the admin above all.
  "frame-ancestors": ["'none'"],
};

export const contentSecurityPolicy = Object.entries(policy)
  .map(([directive, sources]) => [directive, ...sources].join(" "))
  .join("; ");

export const securityHeaders = [
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
  // The older spelling of frame-ancestors, for browsers that predate it.
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), browsing-topics=()" },
];
