import type { Metadata } from "next";
import Link from "next/link";
import { STUDY_LEVELS, SUBJECT_CATEGORIES } from "@afterclass/core";
import { identity } from "@afterclass/server";
import { ActionForm, Field, Select, SubmitButton, TextArea } from "@/components/ui/form";
import { Avatar, ButtonLink, Card, PageHeader, StatusPill } from "@/components/ui/primitives";
import { date } from "@/lib/format";
import { requireMember } from "@/lib/session";
import { updateProfileAction } from "./actions";
import { SettingsNav } from "./settings-nav";

export const metadata: Metadata = { title: "Profile and settings" };

export default async function SettingsProfilePage() {
  const actor = await requireMember();
  const profile = await identity.getProfile(actor);
  return (
    <>
      <PageHeader title="Profile and settings" />
      <SettingsNav current="profile" />
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_19rem]">
        <ActionForm action={updateProfileAction} className="space-y-5">
          <Field name="displayName" label="Name" required defaultValue={profile.display_name} autoComplete="name" hint="Shown on your posts and to the people you work with." />
          <TextArea name="bio" label="About you" rows={3} maxLength={600} defaultValue={profile.bio} hint="A line or two for the community. Please do not include contact details." />
          <div className="grid gap-5 sm:grid-cols-2">
            <Select
              name="studyLevel"
              label="Level of study"
              placeholder="Prefer not to say"
              defaultValue={profile.study_level}
              options={STUDY_LEVELS.map((level) => ({ value: level.value, label: level.label }))}
            />
            <Field name="institution" label="University or college" defaultValue={profile.institution} maxLength={120} />
          </div>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field name="country" label="Country code" defaultValue={profile.country} maxLength={2} placeholder="GB" hint="Two letters, for example GB." />
            <Field name="timezone" label="Time zone" required defaultValue={profile.timezone} hint="Session times are shown in this zone." />
          </div>
          <fieldset>
            <legend className="field-label">Interests</legend>
            <p className="field-hint !mt-0 mb-3">Used to suggest communities and experts. Choose as many as you like.</p>
            <div className="space-y-4">
              {SUBJECT_CATEGORIES.map((category) => (
                <div key={category.slug}>
                  <p className="mb-1.5 text-sm font-bold text-muted-ink">{category.name}</p>
                  <div className="flex flex-wrap gap-2">
                    {category.subjects.map((subject) => (
                      <label
                        key={subject.slug}
                        className="flex min-h-[40px] cursor-pointer items-center gap-2 rounded-md border-[1.5px] border-line-strong bg-white px-3 text-sm font-semibold has-[:checked]:border-ink has-[:checked]:bg-lime"
                      >
                        <input type="checkbox" name="interests" value={subject.slug} defaultChecked={profile.interests.includes(subject.slug)} className="h-4 w-4 accent-grape" />
                        {subject.name}
                      </label>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </fieldset>
          <SubmitButton pendingLabel="Saving…">Save profile</SubmitButton>
        </ActionForm>

        <aside className="space-y-4">
          <Card>
            <div className="flex items-center gap-3">
              <Avatar name={profile.display_name} hue={profile.avatar_hue} size="lg" />
              <div className="min-w-0">
                <p className="truncate font-bold">{profile.display_name}</p>
                <p className="truncate text-sm text-muted-ink">{profile.email}</p>
              </div>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <StatusPill tone={profile.email_verified_at ? "positive" : "warning"}>{profile.email_verified_at ? "Email confirmed" : "Email not confirmed"}</StatusPill>
              {actor.talentStatus === "approved" ? <StatusPill tone="positive">Verified expert</StatusPill> : null}
            </div>
            <p className="mt-3 text-sm text-muted-ink">Member since {date(profile.created_at)}</p>
            <div className="mt-4">
              <ButtonLink href={`/app/community/members/${profile.id}`} variant="secondary" size="sm">
                See how others see you
              </ButtonLink>
            </div>
          </Card>
          <Card tone="lavender">
            <h2 className="font-display font-bold">{actor.accountType === "expert" ? "Expert account" : "Client account"}</h2>
            <p className="mt-1 text-sm">
              {actor.accountType === "expert"
                ? "This account offers your services. To hire experts yourself, create a separate client account with another email address."
                : "This account hires experts and posts projects. To offer your own services, create a separate expert account with another email address."}
            </p>
            {actor.accountType === "client" && actor.memberships.length === 0 ? (
              <div className="mt-3 text-sm">
                <Link href="/app/partner/apply" className="link">
                  Register an organisation
                </Link>
              </div>
            ) : null}
          </Card>
        </aside>
      </div>
    </>
  );
}
