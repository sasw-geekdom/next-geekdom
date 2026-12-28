import "server-only";

import { env } from "@/lib/env";
import { ON_LIVE_DOMAIN } from "@/lib/preview";

/*
  A SLACK ALERT, best effort — a Slack "incoming webhook" URL, which posts to
  the one channel it was made for (#club-ops). Unset, nothing happens. Only
  the live site posts: staging and localhost read live data, and a reviewer's
  test shouldn't ping the team. Never throws and never waits long; the
  request is saved and emailed either way.
*/
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export async function slackClubOps(text: string, link: { label: string; url: string }): Promise<boolean> {
  const hook = env(process.env.SLACK_CLUB_OPS_WEBHOOK_URL);
  if (!hook || !ON_LIVE_DOMAIN) return false;
  if (!hook.startsWith("https://hooks.slack.com/")) {
    console.error("[slack] SLACK_CLUB_OPS_WEBHOOK_URL isn't a hooks.slack.com address");
    return false;
  }
  try {
    const res = await fetch(hook, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: `${esc(text)}\n<${link.url}|${esc(link.label)}>` }),
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) console.error("[slack] refused:", res.status);
    return res.ok;
  } catch (e) {
    console.error("[slack] couldn't post", e instanceof Error ? e.message : e);
    return false;
  }
}
