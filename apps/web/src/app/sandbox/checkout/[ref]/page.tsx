import type { Metadata } from "next";
import { Suspense } from "react";
import { ensureServerInitialised, simulated } from "@afterclass/server";
import { Logo } from "@/components/brand/brand";
import { SubmitButton } from "@/components/ui/form";
import { ButtonLink, Notice, PageSkeleton } from "@/components/ui/primitives";
import { money } from "@/lib/format";
import { completeSandboxCheckout } from "./actions";

export const metadata: Metadata = { title: "Simulated checkout", robots: { index: false, follow: false } };

ensureServerInitialised();

/**
 * The simulated payment provider's "hosted checkout" page.
 *
 * This stands in for a real provider's page (for example a hosted card form)
 * until a provider is approved. It asks for no card details and moves no
 * money. Pressing a button records the outcome on the simulated provider's
 * side, which then notifies AfterClass through the same signed webhook a
 * real provider would send.
 */
export default function SandboxCheckoutPage(props: PageProps<"/sandbox/checkout/[ref]">) {
  return (
    <div className="min-h-dvh bg-ink px-4 py-8 text-ink sm:py-14">
      <main id="main" className="mx-auto max-w-lg">
        <div className="mb-4 rounded-md border-[1.5px] border-ink bg-[#FFE08A] px-4 py-3 text-center font-bold">
          SIMULATED PAYMENT PROVIDER — no card is requested and no money moves
        </div>
        <div className="rounded-xl border-[1.5px] border-ink bg-white p-6 sm:p-8">
          <Suspense fallback={<PageSkeleton rows={2} />}>
            <Checkout params={props.params} />
          </Suspense>
        </div>
        <p className="mt-5 text-center text-sm text-white/80">
          Sandbox for <Logo href={null} tone="white" className="!text-base" /> · Not a real payment page
        </p>
      </main>
    </div>
  );
}

async function Checkout({ params }: { params: PageProps<"/sandbox/checkout/[ref]">["params"] }) {
  const { ref } = await params;
  const session = /^cs_sim_[A-Za-z0-9_-]{10,}$/.test(ref) ? await simulated.getSimulatedCheckout(ref) : null;
  if (!session) {
    return (
      <>
        <h1 className="text-2xl font-bold">Checkout session not found</h1>
        <p className="mt-2 text-muted-ink">This link is not valid. Go back to your booking and start payment again.</p>
        <div className="mt-6">
          <ButtonLink href="/app">Back to AfterClass</ButtonLink>
        </div>
      </>
    );
  }
  if (session.status !== "open") {
    return (
      <>
        <h1 className="text-2xl font-bold">{session.status === "paid" ? "Payment complete (simulated)" : "This session is closed"}</h1>
        <p className="mt-2 text-muted-ink">
          {session.status === "paid"
            ? "The simulated provider has notified AfterClass. Your booking updates as soon as that notification is verified."
            : "No payment was taken. You can start again from your booking."}
        </p>
        <div className="mt-6">
          <ButtonLink href={session.returnUrl}>Return to my booking</ButtonLink>
        </div>
      </>
    );
  }
  return (
    <>
      <p className="eyebrow text-muted-ink">Pay AfterClass</p>
      <h1 className="mt-2 text-2xl font-bold">{session.description}</h1>
      <p className="mt-5 font-display text-[2.5rem] font-bold leading-none tracking-tight">{money(session.amountMinor, session.currency)}</p>
      <p className="mt-1 text-sm text-muted-ink">Total, including the AfterClass service fee shown on your booking.</p>

      <Notice tone="warning" className="mt-6" title="This is a test environment">
        A real provider would collect your payment details here. Choose an outcome to simulate instead.
      </Notice>

      <div className="mt-6 grid gap-3 sm:grid-cols-2">
        <form action={completeSandboxCheckout}>
          <input type="hidden" name="ref" value={session.sessionRef} />
          <input type="hidden" name="outcome" value="success" />
          <SubmitButton className="w-full" pendingLabel="Processing…">
            Simulate successful payment
          </SubmitButton>
        </form>
        <form action={completeSandboxCheckout}>
          <input type="hidden" name="ref" value={session.sessionRef} />
          <input type="hidden" name="outcome" value="failure" />
          <SubmitButton variant="secondary" className="w-full" pendingLabel="Processing…">
            Simulate declined payment
          </SubmitButton>
        </form>
      </div>
      <p className="mt-5 text-sm">
        <a href={session.returnUrl} className="link">
          Cancel and return to my booking
        </a>
      </p>
    </>
  );
}
