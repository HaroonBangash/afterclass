import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { AppError, calculateFees, formatBps, formatMoney } from "@afterclass/core";
import { fees as feeService, talent } from "@afterclass/server";
import { Rosette } from "@/components/brand/brand";
import { FORMAT_LABEL } from "@/components/marketing/cards";
import { JsonLd, TickList, Wrap } from "@/components/marketing/parts";
import { ButtonLink, PageSkeleton } from "@/components/ui/primitives";
import { isUuid } from "@/lib/format";

type Params = PageProps<"/services/[id]">["params"];

async function load(id: string): Promise<talent.ListingView | null> {
  if (!isUuid(id)) return null;
  try {
    return await talent.getPublicListing(id);
  } catch (error) {
    if (error instanceof AppError && error.code === "NOT_FOUND") return null;
    throw error;
  }
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { id } = await params;
  const listing = await load(id).catch(() => null);
  if (!listing) return { title: "Service not found", robots: { index: false } };
  return {
    title: `${listing.title} — ${listing.subject} with ${listing.talent_name}`,
    description: listing.outcomes.slice(0, 200),
    alternates: { canonical: `/services/${listing.id}` },
  };
}

export default function ServicePage(props: PageProps<"/services/[id]">) {
  return (
    <Wrap className="py-10 sm:py-14">
      <Suspense fallback={<PageSkeleton rows={4} />}>
        <Detail params={props.params} />
      </Suspense>
    </Wrap>
  );
}

async function Detail({ params }: { params: Params }) {
  const { id } = await params;
  await connection();
  const listing = await load(id);
  if (!listing) notFound();
  const rates = await feeService.currentFeeRates("student");
  const fees = calculateFees(listing.price_minor, rates);
  const firstName = listing.talent_name.split(" ")[0] ?? listing.talent_name;
  // Outcomes are written as a sentence or a few; split on sentence ends for a scannable list.
  const outcomes = listing.outcomes.split(/(?<=[.;])\s+/).map((item) => item.replace(/[.;]$/, "").trim()).filter(Boolean);

  return (
    <>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "Service",
          name: listing.title,
          description: listing.description,
          serviceType: `${listing.subject} tutoring`,
          provider: { "@type": "Person", name: listing.talent_name },
          offers: { "@type": "Offer", price: (fees.totalMinor / 100).toFixed(2), priceCurrency: listing.currency },
        }}
      />
      <Link href="/services" className="link mb-6 inline-flex items-center gap-1 text-sm no-underline hover:underline">
        <span aria-hidden>←</span> All services
      </Link>
      <div className="grid gap-10 lg:grid-cols-[minmax(0,2fr)_minmax(18rem,1fr)]">
        <div className="min-w-0">
          <p className="eyebrow text-grape-deep">
            {listing.category} · {listing.subject}
          </p>
          <h1 className="mt-3 text-[2rem] font-bold leading-tight sm:text-[2.6rem]">{listing.title}</h1>
          <p className="mt-3 text-muted-ink">
            {FORMAT_LABEL[listing.format] ?? listing.format} · {listing.session_minutes} minutes · online
          </p>

          <section aria-labelledby="what" className="mt-8">
            <h2 id="what" className="text-xl font-bold">
              What happens in the session
            </h2>
            <p className="mt-3 max-w-reading whitespace-pre-line text-[1.0625rem] leading-relaxed">{listing.description}</p>
          </section>

          <section aria-labelledby="outcomes" className="mt-8 rounded-xl border-[1.5px] border-ink bg-lime-soft p-6">
            <h2 id="outcomes" className="font-display text-lg font-bold">
              By the end you should be able to
            </h2>
            <div className="mt-4">
              <TickList items={outcomes.length > 0 ? outcomes : [listing.outcomes]} />
            </div>
            <p className="mt-4 text-sm text-muted-ink">These are learning aims, not guarantees. How far you get depends on where you start and the practice you put in.</p>
          </section>

          <section aria-labelledby="expert" className="mt-8">
            <h2 id="expert" className="text-xl font-bold">
              Your expert
            </h2>
            <Link href={`/experts/${listing.talent_id}`} className="mt-3 flex items-center gap-4 rounded-lg border border-line bg-white p-5 no-underline hover:border-ink">
              <Rosette className="h-11 w-11 shrink-0" />
              <span>
                <span className="block font-display text-lg font-bold">{listing.talent_name}</span>
                <span className="block text-[0.9375rem] text-muted-ink">Verified in {listing.subject}. See qualifications, availability and reviews →</span>
              </span>
            </Link>
          </section>

          <section aria-labelledby="cancel" className="mt-8">
            <h2 id="cancel" className="text-xl font-bold">
              Changes and cancellation
            </h2>
            <p className="mt-3 max-w-reading">
              {listing.cancellation_terms ?? `${firstName} has not set specific terms, so the standard AfterClass policy applies.`}
            </p>
            <p className="mt-2 max-w-reading text-muted-ink">
              Session times are agreed by both of you after booking and can be moved by mutual consent. Refunds are decided by a person on our finance team under the{" "}
              <Link href="/pricing#refunds" className="link">
                cancellation policy
              </Link>
              .
            </p>
          </section>
        </div>

        <aside aria-label="Price and booking" className="lg:sticky lg:top-24 lg:self-start">
          <div className="rounded-xl border-[1.5px] border-ink bg-white p-6 shadow-sticker">
            <h2 className="font-display text-lg font-bold">Price, in full</h2>
            <dl className="mt-4 space-y-2.5">
              <div className="flex items-baseline justify-between gap-4">
                <dt>Session</dt>
                <dd className="font-bold">{formatMoney(fees.baseMinor)}</dd>
              </div>
              <div className="flex items-baseline justify-between gap-4">
                <dt>Service fee ({formatBps(fees.rates.buyerFeeBps)})</dt>
                <dd className="font-bold">{formatMoney(fees.buyerFeeMinor)}</dd>
              </div>
              <div className="flex items-baseline justify-between gap-4 border-t-[1.5px] border-ink pt-2.5 text-lg">
                <dt className="font-bold">You would pay</dt>
                <dd className="font-display font-bold">{formatMoney(fees.totalMinor)}</dd>
              </div>
            </dl>
            <p className="mt-2 text-sm text-muted-ink">Before any applicable taxes. The final price is confirmed in {firstName}&rsquo;s proposal, and you see it again before you pay.</p>
            <ButtonLink href={`/app/student/requests/new?listing=${listing.id}`} className="mt-5 w-full">
              Request this session
            </ButtonLink>
            <p className="mt-3 text-sm text-muted-ink">Requesting is free. Our team reviews every request before it reaches the expert.</p>
          </div>
        </aside>
      </div>
    </>
  );
}
