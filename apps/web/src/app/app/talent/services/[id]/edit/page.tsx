import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { fees, talent } from "@afterclass/server";
import { Card, Notice, PageHeader } from "@/components/ui/primitives";
import { ensureTalentProfile } from "@/features/talent/gate";
import { ListingForm } from "@/features/talent/listing-form";
import { uuidOr404 } from "@/lib/load";
import { requireMember } from "@/lib/session";

export const metadata: Metadata = { title: "Edit service" };

export default async function EditServicePage({ params }: PageProps<"/app/talent/services/[id]/edit">) {
  const actor = await requireMember();
  const status = ensureTalentProfile(actor);
  const listingId = uuidOr404((await params).id);
  if (status !== "approved") redirect("/app/talent/services");
  const [listings, profile, rates] = await Promise.all([talent.listListings({ talentId: actor.accountId }), talent.getMyTalentProfile(actor), fees.currentFeeRates("student")]);
  // Only this specialist's own listings are ever loaded, so another person's id is simply not found.
  const listing = listings.find((item) => item.id === listingId);
  if (!listing) notFound();
  if (listing.state === "archived") redirect("/app/talent/services");
  const subjects = (profile?.skills ?? []).filter((skill) => skill.verified).map((skill) => ({ slug: skill.slug, name: skill.name, category: skill.category }));
  return (
    <>
      <PageHeader back={{ href: "/app/talent/services", label: "Services" }} title="Edit service" />
      {listing.state === "published" ? (
        <Notice tone="warning" title="Editing a published service" className="mb-6">
          Saving sends it back to review. It is hidden from learners until the new version is approved.
        </Notice>
      ) : null}
      {listing.state === "rejected" && listing.moderation_reason ? (
        <Notice tone="danger" title="Why it was not approved" className="mb-6">
          <p className="whitespace-pre-line">{listing.moderation_reason}</p>
        </Notice>
      ) : null}
      <Card>
        <ListingForm
          subjects={subjects}
          rates={rates}
          values={{
            listingId: listing.id,
            subjectSlug: listing.subject_slug,
            title: listing.title,
            description: listing.description,
            outcomes: listing.outcomes,
            format: listing.format,
            sessionMinutes: listing.session_minutes,
            price: (listing.price_minor / 100).toFixed(2),
            cancellationTerms: listing.cancellation_terms,
          }}
        />
      </Card>
    </>
  );
}
