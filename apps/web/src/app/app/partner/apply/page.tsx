import type { Metadata } from "next";
import Link from "next/link";
import { ORG_TYPES, PROHIBITED_SUPPORT } from "@afterclass/core";
import { Building } from "@/components/brand/brand";
import { ActionForm, Checkbox, Field, Select, SubmitButton, TextArea } from "@/components/ui/form";
import { ButtonLink, Card, Notice, PageHeader } from "@/components/ui/primitives";
import { applyOrganisationAction } from "@/features/partner/actions";
import { requireMember } from "@/lib/session";

export const metadata: Metadata = { title: "Register an organisation" };

export default async function PartnerApplyPage() {
  const actor = await requireMember();
  return (
    <>
      <PageHeader
        eyebrow="AfterClass Partners"
        title="Register your organisation"
        lede="For tutoring agencies, language schools, education consultancies, training providers and independent educational professionals who arrange legitimate learning support for their own learners."
      />

      {actor.memberships.length > 0 ? (
        <Notice tone="info" className="mb-6" title="You already belong to an organisation">
          <ul className="mt-1 space-y-1">
            {actor.memberships.map((membership) => (
              <li key={membership.orgId}>
                <Link href={`/app/partner/${membership.orgId}`} className="link">
                  Open {membership.orgName}
                </Link>
              </li>
            ))}
          </ul>
        </Notice>
      ) : null}

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div>
          {!actor.emailVerified ? (
            <Notice tone="warning" title="Confirm your email first">
              You need a confirmed email address before you can apply for an organisation.
            </Notice>
          ) : (
            <Card>
              <ActionForm action={applyOrganisationAction} className="space-y-5">
                <div className="grid gap-5 sm:grid-cols-2">
                  <Field name="legalName" label="Registered legal name" required maxLength={160} />
                  <Field name="tradingName" label="Trading name" maxLength={160} hint="If different from the legal name." />
                </div>
                <div className="grid gap-5 sm:grid-cols-3">
                  <Select name="orgType" label="Type of organisation" required placeholder="Choose one" options={ORG_TYPES.map((type) => ({ value: type.value, label: type.label }))} />
                  <Field name="country" label="Country" required maxLength={2} defaultValue="GB" hint="Two-letter code, e.g. GB." />
                  <Field name="registrationNumber" label="Registration number" maxLength={60} hint="Company or charity number, if you have one." />
                </div>
                <Field name="website" label="Website" type="url" placeholder="https://…" hint="Where you describe your services publicly. Our team reviews it." />
                <TextArea
                  name="serviceDescription"
                  label="What services do you provide to learners?"
                  required
                  rows={4}
                  maxLength={2000}
                  hint="At least 80 characters. What you actually offer, to whom, and in which subjects."
                />
                <TextArea
                  name="learnerAuthorisationProcess"
                  label="How do your learners agree to specialist support?"
                  required
                  rows={3}
                  maxLength={1500}
                  hint="For example a service agreement or enrolment terms that tell learners an AfterClass specialist may teach them, and what is shared."
                />
                <div className="grid gap-5 sm:grid-cols-2">
                  <Field name="representativeRole" label="Your role in the organisation" required maxLength={100} placeholder="e.g. Director" />
                  <Field name="billingEmail" label="Billing email" type="email" required hint="Where organisation invoices are addressed." />
                </div>
                <div className="space-y-3.5 rounded-lg bg-grape-wash p-4">
                  <Checkbox name="authorityConfirmed" label="I am authorised to act for this organisation and to accept terms on its behalf." />
                  <Checkbox
                    name="integrityConfirmed"
                    label="This organisation does not provide, arrange or advertise completed assessed work, exam assistance, impersonation or fabricated research, and will not ask AfterClass specialists for them."
                  />
                </div>
                <SubmitButton pendingLabel="Submitting…">Submit application</SubmitButton>
                <p className="text-sm text-muted-ink">
                  You become the organisation&rsquo;s owner. A person on our team reviews every application; applying does not guarantee approval, and we cannot promise a
                  decision time.
                </p>
              </ActionForm>
            </Card>
          )}
        </div>

        <aside className="space-y-4">
          <Card tone="blue">
            <Building className="h-16 w-auto" />
            <h2 className="mt-3 text-lg font-bold">What we check</h2>
            <ul className="mt-2 list-disc space-y-1.5 pl-5 text-[0.9375rem]">
              <li>That the business is real and you can act for it.</li>
              <li>The services it actually offers to the public.</li>
              <li>How learners are told about, and agree to, specialist support.</li>
            </ul>
          </Card>
          <Card>
            <h2 className="text-lg font-bold">Who we decline</h2>
            <p className="mt-2 text-[0.9375rem] text-muted-ink">Organisations that offer or arrange any of the following are declined. The same rules apply to partners as to students:</p>
            <ul className="mt-2 space-y-1.5 text-[0.9375rem]">
              {PROHIBITED_SUPPORT.map((item) => (
                <li key={item} className="flex gap-2">
                  <span aria-hidden className="font-bold text-danger-ink">
                    ✕
                  </span>
                  {item}
                </li>
              ))}
            </ul>
          </Card>
          <ButtonLink href="/partners" variant="quiet">
            How AfterClass Partners works →
          </ButtonLink>
        </aside>
      </div>
    </>
  );
}
