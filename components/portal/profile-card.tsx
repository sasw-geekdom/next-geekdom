"use client";

import * as React from "react";
import { Globe, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Drawer } from "@/components/ui/drawer";
import { MONO } from "@/components/site/section";
import { cn } from "@/lib/utils";
import { ProfileEditor, type ProfileDraft } from "@/components/portal/profile-editor";

/*
  THE DIRECTORY PROFILE, AS A CARD — borrowed from next-angels' profile page.

  The page used to hold the whole ten-field form inline, which is most of
  why the profile scrolled forever. Now the page shows the profile the way
  other members see it — portrait, name, role, headline, "Ask me about",
  links, listed or not — and EDIT opens the form in the slide-out. The card
  is the preview; after saving it shows the change.

  Saving stores it (saveMyProfile) for a member; a staff account sees a
  preview it can't store. Photos aren't stored yet — initials stand in.
*/

function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "?";
}

export function ProfileCard({
  initial,
  save,
  topicSuggestions = [],
}: {
  initial: ProfileDraft;
  /** "Ask me about" topics other members use — the editor's suggestions. */
  topicSuggestions?: string[];
  /** Stores the profile (a member's own). Absent = a design preview (staff). */
  save?: (d: ProfileDraft) => Promise<{ ok: boolean; message: string }>;
}) {
  const [profile, setProfile] = React.useState(initial);
  const [result, setResult] = React.useState<{ ok: boolean; message: string } | null>(null);
  const [open, setOpen] = React.useState(false);
  const [dirty, setDirty] = React.useState(false);
  const [saved, setSaved] = React.useState(false);
  const [listing, setListing] = React.useState(false);
  // A fresh editor each time the drawer opens, starting from the card.
  const [editorKey, setEditorKey] = React.useState(0);
  const edit = () => {
    setEditorKey((k) => k + 1);
    setSaved(false);
    setOpen(true);
  };

  /*
    WHAT'S MISSING, as a nudge — members find each other by these, and an
    imported profile often has only a name and a headline. Each opens the
    editor. Shown only while something's missing, and only to the member.
  */
  const missing = [
    !profile.headline && "a headline",
    !profile.role && "your role",
    profile.askMeAbout.length === 0 && "what to ask you about",
    !profile.bio && "a short bio",
  ].filter((x): x is string => Boolean(x));

  return (
    <section className="flex flex-col border border-border bg-bone-light p-6 sm:p-7">
      <div className="flex items-center justify-between gap-4">
        <h2 className={cn(MONO.label, "text-muted-foreground")}>Directory profile</h2>
        <Button variant="ink" size="sm" onClick={edit}>
          <Pencil className="h-3.5 w-3.5" strokeWidth={1.8} />
          Edit
        </Button>
      </div>

      <div className="mt-5 flex items-center gap-4">
        {profile.photo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={profile.photo} alt="" className="h-14 w-14 shrink-0 border border-border bg-bone object-cover" />
        ) : (
          <span aria-hidden="true" className={cn(MONO.label, "flex h-14 w-14 shrink-0 items-center justify-center bg-graphite text-bone")}>
            {initials(profile.name)}
          </span>
        )}
        <div className="min-w-0">
          <p className="truncate font-medium text-graphite">{profile.name || "Your name"}</p>
          {/* Only what they filled in — a bare "Role" read as their actual role. */}
          {(profile.role || profile.company) && (
            <p className="truncate text-sm text-muted-foreground">{[profile.role, profile.company].filter(Boolean).join(" · ")}</p>
          )}
        </div>
      </div>
      <p className="mt-4 leading-relaxed text-graphite">
        {profile.headline || "Add a headline — one line on what you're building."}
      </p>
      {profile.askMeAbout.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-1.5">
          {profile.askMeAbout.map((t) => (
            <span key={t} className="border border-border bg-bone px-2 py-0.5 text-xs text-graphite">{t}</span>
          ))}
        </div>
      )}

      {missing.length > 0 && (
        <div className="mt-6 border border-dashed border-border px-4 py-3">
          <p className="text-sm text-graphite">Complete your profile — members find each other by what&rsquo;s here.</p>
          <p className="mt-1.5 text-sm text-muted-foreground">
            Add{" "}
            {missing.map((m, i) => (
              <React.Fragment key={m}>
                {i > 0 && (i === missing.length - 1 ? " and " : ", ")}
                <button type="button" onClick={edit} className="text-graphite underline decoration-clay decoration-1 underline-offset-2">
                  {m}
                </button>
              </React.Fragment>
            ))}
            .
          </p>
        </div>
      )}

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
        {/*
          THE DIRECTORY SWITCH, on the card — hiding took Edit and a hunt for
          the setting. Saves the moment it's flipped (a member's own profile).
        */}
        <div className="flex flex-col gap-1">
          <Switch
            checked={profile.listed}
            disabled={listing}
            onChange={async (v) => {
              const next = { ...profile, listed: v };
              setProfile(next);
              setResult(null);
              if (!save) return;
              setListing(true);
              const res = await save(next);
              setListing(false);
              if (!res.ok) setProfile(profile);
              setResult(res);
            }}
            label="List me in the member directory"
          />
          <p className="text-[13px] text-muted-foreground">
            {profile.listed ? "Other members can find you and ask for an intro." : "You're hidden — other members can't find you."}
          </p>
        </div>
        {(profile.linkedin || profile.website) && (
          <div className="flex gap-2">
            {profile.linkedin && (
              <a href={profile.linkedin} target="_blank" rel="noreferrer noopener" aria-label="Your LinkedIn (opens in a new tab)" className="inline-flex h-8 w-8 items-center justify-center border border-border bg-bone hover:border-graphite">
                {/* LinkedIn's official [in] logo, black, unaltered — public/brand/third-party/README.md */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/brand/third-party/linkedin-in-black.png" alt="" width={17} height={16} className="h-4 w-auto" />
              </a>
            )}
            {profile.website && (
              <a href={profile.website} target="_blank" rel="noreferrer noopener" aria-label="Your website (opens in a new tab)" className="inline-flex h-8 w-8 items-center justify-center border border-border bg-bone text-graphite hover:border-graphite">
                <Globe className="h-4 w-4" strokeWidth={1.6} />
              </a>
            )}
          </div>
        )}
      </div>
      {saved && !save && (
        <p role="status" className="mt-3 text-sm text-muted-foreground">
          Preview only — staff accounts have no profile to store.
        </p>
      )}
      {result && (
        <p role={result.ok ? "status" : "alert"} className={cn("mt-3 text-sm", result.ok ? "text-muted-foreground" : "text-geekdom-red")}>
          {result.message}
        </p>
      )}

      <Drawer
        open={open}
        onClose={() => setOpen(false)}
        unsaved={dirty}
        eyebrow="Directory profile"
        title="Edit your profile"
        footer={
          <>
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="profile-form" variant="ink">
              Save profile
            </Button>
          </>
        }
      >
        <ProfileEditor
          key={editorKey}
          onDirty={setDirty}
          initial={profile}
          formId="profile-form"
          topicSuggestions={topicSuggestions}
          onSave={async (d) => {
            setProfile(d);
            setSaved(true);
            setOpen(false);
            setResult(null);
            if (save) setResult(await save(d));
          }}
        />
      </Drawer>
    </section>
  );
}
