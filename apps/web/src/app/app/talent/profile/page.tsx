import type { Metadata } from "next";
import Link from "next/link";
import { LANGUAGES, PERMITTED_SUPPORT, SUBJECT_CATEGORIES, WEEKDAYS, minutesToClock } from "@afterclass/core";
import { talent } from "@afterclass/server";
import { Rosette } from "@/components/brand/brand";
import { ActionForm, Checkbox, Field, Select, SubmitButton, TextArea } from "@/components/ui/form";
import { ButtonLink, Card, Notice, PageHeader, SectionHeading, StatusPill } from "@/components/ui/primitives";
import {
  addPortfolioItemAction,
  removePortfolioItemAction,
  saveTalentProfileAction,
  setAvailabilityAction,
  startTalentApplicationAction,
  submitTalentApplicationAction,
} from "@/features/talent/actions";
import { EvidenceRows, GroupError } from "@/features/talent/form-parts";
import { TALENT_STATUS_COPY, TalentStatusPill } from "@/features/talent/gate";
import { date, param } from "@/lib/format";
import { requireMember } from "@/lib/session";

export const metadata: Metadata = { title: "Talent profile & verification" };

const PORTFOLIO_KIND: Record<string, string> = { qualification: "Qualification", experience: "Experience", portfolio: "Portfolio" };

export default async function TalentProfilePage({ searchParams }: PageProps<"/app/talent/profile">) {
  const actor = await requireMember();
  const query = await searchParams;
  const profile = await talent.getMyTalentProfile(actor);

  /* ── Not a specialist yet: offer to start ─────────────────────────── */
  if (!profile) {
    return (
      <>
        <PageHeader eyebrow="AfterClass Talent" title="Share what you know" lede="Tutors, graduates, lecturers and practitioners teach on AfterClass. One account covers learning and teaching." />
        <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <Card className="space-y-4">
            <Rosette className="h-14 w-14" />
            <h2 className="text-xl font-bold">How becoming an expert works</h2>
            <ol className="list-decimal space-y-2 pl-5">
              <li>Start an application and build your profile: skills, qualifications, experience and rate.</li>
              <li>Submit it with evidence. A person on our verification team checks it; evidence stays private.</li>
              <li>Once verified, you see every client post and learning request, and can message clients and send proposals. Sending them is free.</li>
              <li>You keep your price less a 20% commission, paid after the buyer confirms each session.</li>
            </ol>
            <p className="text-sm text-muted-ink">Starting an application does not make you verified, and we cannot promise approval, work or earnings.</p>
            {actor.emailVerified ? (
              <form action={startTalentApplicationAction}>
                <SubmitButton pendingLabel="Starting…">Start your application</SubmitButton>
              </form>
            ) : (
              <Notice tone="warning">Confirm your email address first, then come back to start your application.</Notice>
            )}
          </Card>
          <Card tone="lime">
            <h2 className="text-lg font-bold">What you would be teaching</h2>
            <ul className="mt-3 space-y-1.5 text-[0.9375rem]">
              {PERMITTED_SUPPORT.map((item) => (
                <li key={item} className="flex gap-2">
                  <span aria-hidden className="font-bold">
                    ✓
                  </span>
                  {item}
                </li>
              ))}
            </ul>
            <p className="mt-3 text-sm">Never assessed work done for a learner, exam help or anything that breaks their institution&rsquo;s rules.</p>
          </Card>
        </div>
      </>
    );
  }

  const status = profile.verification_status as keyof typeof TALENT_STATUS_COPY;
  const copy = TALENT_STATUS_COPY[status];
  const canSubmit = ["draft", "clarification", "rejected"].includes(status);
  const suspended = status === "suspended";
  const mySkills = new Map(profile.skills.map((skill) => [skill.slug, skill.verified]));
  const availabilityRows = [...profile.availability, ...Array.from({ length: 3 }, () => null)].slice(0, 42);
  const complete = profile.headline.length >= 10 && profile.bio.length >= 80 && profile.qualifications.length >= 10 && profile.hourly_rate_minor !== null && profile.skills.length > 0;

  return (
    <>
      <PageHeader
        eyebrow="AfterClass Talent"
        title="Profile & verification"
        lede="What learners see about you, and the evidence our team uses to verify it."
        actions={
          <>
            <TalentStatusPill status={status} />
            {status === "approved" ? (
              <ButtonLink href={`/experts/${profile.account_id}`} variant="secondary" size="sm">
                View public profile
              </ButtonLink>
            ) : null}
          </>
        }
      />

      {param(query.started) ? (
        <Notice tone="positive" title="Application started" className="mb-5">
          Fill in your profile below, then submit it with evidence when you are ready.
        </Notice>
      ) : null}
      {param(query.submitted) ? (
        <Notice tone="positive" title="Application submitted" className="mb-5">
          Thank you. A person on our verification team will review it and we will notify you of the decision.
        </Notice>
      ) : null}

      {/* ── Verification status ──────────────────────────────────────── */}
      <Notice tone={copy.tone} title={copy.title} className="mb-4">
        {copy.body}
      </Notice>
      {profile.latestCase?.decision_reason && ["clarification", "rejected"].includes(status) ? (
        <Notice tone={status === "rejected" ? "danger" : "warning"} title="Note from our verification team" className="mb-4">
          <p className="whitespace-pre-line">{profile.latestCase.decision_reason}</p>
          {profile.latestCase.decided_at ? <p className="mt-1 text-sm">Decided {date(profile.latestCase.decided_at)}.</p> : null}
          {status === "rejected" ? (
            <p className="mt-2 text-sm">
              You can strengthen your evidence and apply again below, or{" "}
              <Link className="link" href={`/app/support/new?category=account&subject=${encodeURIComponent("Appeal: talent application not approved")}`}>
                ask us to look again
              </Link>
              .
            </p>
          ) : null}
        </Notice>
      ) : null}
      {status === "pending" && profile.latestCase ? <p className="mb-4 text-sm text-muted-ink">Submitted {date(profile.latestCase.submitted_at)}. You can keep editing your profile while you wait.</p> : null}

      <div className="mb-10 mt-6 grid gap-3 text-sm sm:grid-cols-3">
        <p className="rounded-lg bg-grape-wash p-3">
          <strong className="block">A person decides.</strong> Verification is never automatic and never comes from signing up.
        </p>
        <p className="rounded-lg bg-grape-wash p-3">
          <strong className="block">Your evidence is private.</strong> Only our verification team sees it. Buyers never do.
        </p>
        <p className="rounded-lg bg-grape-wash p-3">
          <strong className="block">No promised timescale.</strong> We will notify you as soon as there is a decision.
        </p>
      </div>

      {/* ── Profile ──────────────────────────────────────────────────── */}
      <section aria-labelledby="profile" className="mb-12">
        <SectionHeading id="profile">Your profile</SectionHeading>
        {suspended ? (
          <Notice tone="danger">Your profile cannot be edited while it is suspended.</Notice>
        ) : (
          <Card>
            <ActionForm action={saveTalentProfileAction} className="space-y-6">
              <div className="grid gap-5 sm:grid-cols-2">
                <Field name="displayName" label="Name shown to learners" required maxLength={60} defaultValue={profile.display_name} />
                <Field name="hourlyRate" label="Usual hourly rate" required prefix="£" inputMode="decimal" defaultValue={profile.hourly_rate_minor ? (profile.hourly_rate_minor / 100).toFixed(2) : ""} hint="A guide for learners. You set the price of each proposal." />
              </div>
              <Field name="headline" label="Headline" required maxLength={120} defaultValue={profile.headline} hint="One line on what you teach and how. No grade promises." placeholder="e.g. Statistics tutor who makes regression make sense" />
              <TextArea name="bio" label="About you" required rows={5} maxLength={2000} defaultValue={profile.bio} hint="At least 80 characters. How you teach, who you work best with, what a session with you is like." />
              <TextArea name="qualifications" label="Qualifications" required rows={3} maxLength={1500} defaultValue={profile.qualifications} hint="Degrees, certifications and memberships. Only claims you can evidence." />
              <TextArea name="teachingExperience" label="Teaching experience" required rows={3} maxLength={1500} defaultValue={profile.teaching_experience} />
              <Field name="timezone" label="Your time zone" required defaultValue={profile.timezone} hint="For example Europe/London. Your availability below is in this zone." />

              <fieldset>
                <legend className="field-label">Languages you teach in</legend>
                <div className="grid grid-cols-2 gap-x-4 gap-y-2.5 sm:grid-cols-3 lg:grid-cols-4">
                  {LANGUAGES.map((language) => (
                    <Checkbox key={language} name={`lang:${language}`} label={language} defaultChecked={profile.languages.includes(language)} />
                  ))}
                </div>
                <GroupError name="languages" />
              </fieldset>

              <fieldset>
                <legend className="field-label">Skills you would like to teach</legend>
                <p className="field-hint !mt-0 mb-3">
                  Choose up to 10. A skill is only shown to learners, and only matched to requests, once our team has verified it against your evidence.
                </p>
                <div className="grid gap-5 md:grid-cols-3">
                  {SUBJECT_CATEGORIES.map((category) => (
                    <div key={category.slug}>
                      <p className="mb-2 text-sm font-bold text-muted-ink">{category.name}</p>
                      <div className="space-y-2.5">
                        {category.subjects.map((subject) => (
                          <Checkbox
                            key={subject.slug}
                            name={`skill:${subject.slug}`}
                            defaultChecked={mySkills.has(subject.slug)}
                            label={
                              <>
                                {subject.name}{" "}
                                {mySkills.get(subject.slug) === true ? (
                                  <StatusPill tone="positive">Verified</StatusPill>
                                ) : mySkills.has(subject.slug) ? (
                                  <StatusPill tone="info">Awaiting verification</StatusPill>
                                ) : null}
                              </>
                            }
                          />
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
                <GroupError name="skills" />
              </fieldset>

              <SubmitButton pendingLabel="Saving…">Save profile</SubmitButton>
            </ActionForm>
          </Card>
        )}
      </section>

      {/* ── Availability ─────────────────────────────────────────────── */}
      {!suspended ? (
        <section aria-labelledby="availability" className="mb-12">
          <SectionHeading id="availability">Weekly availability</SectionHeading>
          <Card>
            <p className="mb-4 text-muted-ink">
              When you are usually free to teach, in your own time zone ({profile.timezone}). Learners can filter by day; each session time is still agreed with the buyer.
            </p>
            <ActionForm action={setAvailabilityAction} successMessage="Availability saved.">
              <input type="hidden" name="rows" value={availabilityRows.length} />
              <div className="space-y-2.5">
                {availabilityRows.map((slot, index) => (
                  <div key={index} className="grid grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)] gap-2.5">
                    <div>
                      <label htmlFor={`weekday_${index}`} className={index === 0 ? "field-label" : "sr-only"}>
                        Day{index === 0 ? null : ` (row ${index + 1})`}
                      </label>
                      <select id={`weekday_${index}`} name={`weekday_${index}`} defaultValue={slot?.weekday ?? 0} className="input">
                        {WEEKDAYS.map((day, weekday) => (
                          <option key={day} value={weekday}>
                            {day}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor={`start_${index}`} className={index === 0 ? "field-label" : "sr-only"}>
                        From{index === 0 ? null : ` (row ${index + 1})`}
                      </label>
                      <input id={`start_${index}`} name={`start_${index}`} type="time" defaultValue={slot ? minutesToClock(slot.start_minute) : ""} className="input" />
                    </div>
                    <div>
                      <label htmlFor={`end_${index}`} className={index === 0 ? "field-label" : "sr-only"}>
                        Until{index === 0 ? null : ` (row ${index + 1})`}
                      </label>
                      <input id={`end_${index}`} name={`end_${index}`} type="time" defaultValue={slot ? minutesToClock(Math.min(slot.end_minute, 1439)) : ""} className="input" />
                    </div>
                  </div>
                ))}
              </div>
              <p className="field-hint">Leave a row&rsquo;s times empty to remove it. Save to get three more blank rows.</p>
              <div className="mt-4">
                <SubmitButton variant="secondary" pendingLabel="Saving…">
                  Save availability
                </SubmitButton>
              </div>
            </ActionForm>
          </Card>
        </section>
      ) : null}

      {/* ── Qualifications, experience, portfolio ────────────────────── */}
      {!suspended ? (
        <section aria-labelledby="portfolio" className="mb-12">
          <SectionHeading id="portfolio">Qualifications and experience</SectionHeading>
          <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <div>
              {profile.portfolio.length === 0 ? (
                <p className="rounded-lg border border-dashed border-line-strong bg-white p-5 text-muted-ink">
                  Nothing listed yet. Add the qualifications and roles that support the skills you want to teach.
                </p>
              ) : (
                <ul className="space-y-2.5">
                  {profile.portfolio.map((item) => (
                    <li key={item.id} className="card flex flex-wrap items-start justify-between gap-3 p-4">
                      <div className="min-w-0">
                        <p className="flex flex-wrap items-center gap-2 font-bold">
                          {item.title}
                          {item.verified ? <StatusPill tone="positive">Verified</StatusPill> : null}
                        </p>
                        <p className="text-sm text-muted-ink">
                          {PORTFOLIO_KIND[item.kind] ?? item.kind}
                          {item.organisation ? ` · ${item.organisation}` : ""}
                          {item.start_year || item.end_year ? ` · ${item.start_year ?? ""}${item.start_year ? "–" : ""}${item.end_year ?? (item.start_year ? "present" : "")}` : ""}
                        </p>
                        {item.description ? <p className="mt-1 text-[0.9375rem]">{item.description}</p> : null}
                      </div>
                      <form action={removePortfolioItemAction}>
                        <input type="hidden" name="itemId" value={item.id} />
                        <button type="submit" className="btn btn-quiet btn-sm" aria-label={`Remove ${item.title}`}>
                          Remove
                        </button>
                      </form>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <Card>
              <h3 className="mb-3 text-lg font-bold">Add an item</h3>
              <ActionForm action={addPortfolioItemAction} resetOnSuccess className="space-y-4">
                <Select
                  name="kind"
                  label="Type"
                  required
                  defaultValue="qualification"
                  options={[
                    { value: "qualification", label: "Qualification" },
                    { value: "experience", label: "Experience" },
                    { value: "portfolio", label: "Portfolio" },
                  ]}
                />
                <Field name="title" label="Title" required maxLength={140} placeholder="e.g. MSc Statistics" />
                <Field name="organisation" label="Organisation" maxLength={140} placeholder="e.g. University of Leeds" />
                <div className="grid grid-cols-2 gap-3">
                  <Field name="startYear" label="From" type="number" min={1960} max={2100} placeholder="2018" />
                  <Field name="endYear" label="To" type="number" min={1960} max={2100} placeholder="2019" />
                </div>
                <TextArea name="description" label="Details" rows={2} maxLength={800} />
                <SubmitButton variant="secondary" pendingLabel="Adding…">
                  Add
                </SubmitButton>
              </ActionForm>
            </Card>
          </div>
        </section>
      ) : null}

      {/* ── Submit for verification ──────────────────────────────────── */}
      {canSubmit ? (
        <section aria-labelledby="apply">
          <SectionHeading id="apply">{status === "draft" ? "Submit for verification" : "Submit again"}</SectionHeading>
          {!complete ? (
            <Notice tone="warning" title="Complete your profile first">
              Before you can submit, save a headline, an &ldquo;about you&rdquo; of at least 80 characters, your qualifications, an hourly rate and at least one skill.
            </Notice>
          ) : !actor.emailVerified ? (
            <Notice tone="warning">Confirm your email address before submitting your application.</Notice>
          ) : (
            <Card>
              <ActionForm action={submitTalentApplicationAction} className="space-y-5">
                <TextArea
                  name="statement"
                  label="Why you would like to teach on AfterClass"
                  required
                  rows={4}
                  maxLength={2000}
                  hint="A few sentences for the person reviewing your application. Mention anything that helps them check your evidence."
                />
                <div>
                  <p className="field-label">Evidence</p>
                  <p className="field-hint !mt-0 mb-3">
                    At least one item: something that lets us confirm a qualification or your teaching experience. A link we can check, a document, or both. Kept private and seen only by our verification team.
                  </p>
                  <EvidenceRows />
                </div>
                <div className="space-y-3.5 rounded-lg bg-grape-wash p-4">
                  <Checkbox
                    name="integrityAgreement"
                    label="I will only teach, coach and give permitted feedback. I will never complete assessed work, help in exams, impersonate a learner or promise grades."
                  />
                  <Checkbox name="rightToWorkConfirmed" label="I am entitled to provide these services where I live, and what I have told you is true." />
                </div>
                <SubmitButton pendingLabel="Submitting…">Submit for verification</SubmitButton>
                <p className="text-sm text-muted-ink">Submitting does not guarantee approval. If our team needs more, they will ask.</p>
              </ActionForm>
            </Card>
          )}
        </section>
      ) : null}
    </>
  );
}
