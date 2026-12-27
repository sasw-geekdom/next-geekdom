/*
  GEEKDOM'S APPLICATION QUESTIONS — the ones their Typeform asked, word for
  word, now asked by /apply (November 2026). Read off the Airtable that held
  their answers ("MASTER - ALL"), so imported applications and new ones
  read the same in the admin. Options are verbatim, commas and all.

  Ours on top: the plan picker, and Company (required for Team and
  Enterprise — a team is a company's).

  PURE: the form, the schema, the admin and the importer read it.
*/

/** Both lists are in the Typeform's order (the letter shortcuts follow it). */
export const HEARD_ABOUT = ["Friend or colleague", "Social media", "Online search", "Event or meetup", "Other"] as const;

export const DESCRIBES = [
  "Working on a startup nights and weekends, still employed elsewhere",
  "Working on my startup full-time",
  "Earning early revenue (under $10K MRR or equivalent)",
  "Generating real revenue ($10K+ MRR or equivalent)",
  "Funded (pre-seed, seed, or later)",
  "Between things – recently sold, paused, or exploring what's next",
  "Innovating inside a company",
  "I'm startup and tech curious",
  "Other",
] as const;

/**
 * The questions' wording, in order — the form's labels and the admin's
 * headings. Word for word from GEEKDOM'S TYPEFORM ("Geekdom Member
 * Application", the form geekdom.com opened before this site), which is what
 * applicants read — city, shipped, links and other communities were the
 * shorter Airtable column names until December 2026. The Airtable import
 * reads its CSV by those COLUMN names (scripts/import-airtable.mjs), so
 * changing a question here never touches the import.
 */
export const Q = {
  city: "City you currently work from",
  site: "LinkedIn or personal site",
  heardAbout: "How did you hear about Geekdom?",
  heardAboutOther: "Other (how did you hear?)",
  brag: "Brag about yourself in one sentence.",
  building: "What are you building?",
  shipped: "What's the most concrete thing you've shipped, sold, or built in the last 90 days? If the honest answer is \"still figuring it out,\" that's okay.",
  links: "Drop any links to demos, repos, product sites, or other cool things you're building here.",
  describes: "Which best describes you? Pick all that apply.",
  describesOther: "Other (which describes you?)",
  whyGeekdom: "Why do you want to be a part of Geekdom specifically?",
  giveBack: "What will you give back to the community?",
  excited: "What are you most excited to do over the next 6 months as a member of Geekdom?",
  otherCommunities: "Are you currently part of another community, accelerator, incubator, or program? If so, which one(s)?",
  anythingElse: "Anything else we should know or you want to share?",
  currentMember: "I'm a current Geekdom member.",
} as const;
