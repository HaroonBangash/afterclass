import type { Metadata } from "next";
import { fees, talent } from "@afterclass/server";
import { ButtonLink, Card, Notice, PageHeader } from "@/components/ui/primitives";
import { AvailableOnceVerified, ensureTalentProfile } from "@/features/talent/gate";
import { ListingForm } from "@/features/talent/listing-form";
import { requireMember } from "@/lib/session";

export const metadata: Metadata = { title: "New service" };

export default async function NewServicePage() {
  const actor = await requireMember();
  const status = ensureTalentProfile(actor);
  if (status !== "approved") {
    return (
      <>
        <PageHeader back={{ href: "/app/talent/services", label: "Services" }} title="New service" />
        <AvailableOnceVerified status={status} feature="Service listings" />
      </>
    );
  }
  const [profile, rates] = await Promise.all([talent.getMyTalentProfile(actor), fees.currentFeeRates("student")]);
  const subjects = (profile?.skills ?? []).filter((skill) => skill.verified).map((skill) => ({ slug: skill.slug, name: skill.name, category: skill.category }));
  return (
    <>
      <PageHeader back={{ href: "/app/talent/services", label: "Services" }} title="New service" lede="A session you are happy to teach again and again, described so a learner knows exactly what they will get." />
      {subjects.length === 0 ? (
        <Notice tone="warning" title="No verified skills yet" action={<ButtonLink href="/app/talent/profile" size="sm" variant="secondary">Go to my profile</ButtonLink>}>
          Services can only be listed in subjects our team has verified on your profile.
        </Notice>
      ) : (
        <Card>
          <ListingForm subjects={subjects} rates={rates} values={{ price: profile?.hourly_rate_minor ? (profile.hourly_rate_minor / 100).toFixed(2) : "" }} />
        </Card>
      )}
    </>
  );
}
