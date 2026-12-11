import Link from "next/link";
import { Smile, Sticker } from "@/components/brand/brand";
import { ButtonLink } from "@/components/ui/primitives";

/**
 * The "not found" message without any page chrome, so it can sit inside the marketing layout
 * (which already has the header, `<main>` and footer) or inside the root fallback, which adds its own.
 */
export function NotFoundBody() {
  return (
    <div className="mx-auto grid max-w-content items-center gap-10 px-5 py-16 sm:px-8 sm:py-24 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <div>
        <Sticker color="peach" tilt={-4}>
          404 — not here
        </Sticker>
        <h1 className="mt-6 text-[2.4rem] font-bold leading-[1.03] tracking-[-0.03em] sm:text-[3.5rem]">We looked everywhere. Even under the library sofa.</h1>
        <p className="mt-5 max-w-xl text-lg text-muted-ink">
          The page you asked for does not exist, has moved, or is not available to you. If you followed a link to an expert or a service, it may no longer be listed.
        </p>
        <div className="mt-8 flex flex-wrap gap-3.5">
          <ButtonLink href="/">Back to the home page</ButtonLink>
          <ButtonLink href="/explore" variant="secondary">
            Find an expert
          </ButtonLink>
        </div>
        <p className="mt-6 flex flex-wrap gap-x-6 gap-y-2">
          <Link href="/help" className="link">
            Help centre
          </Link>
          <Link href="/community" className="link">
            Community
          </Link>
          <Link href="/contact" className="link">
            Tell us about a broken link
          </Link>
        </p>
      </div>
      <div aria-hidden className="hidden justify-self-center md:block">
        <Smile className="h-48 w-48 -rotate-12" fill="#FFE2CF" />
      </div>
    </div>
  );
}
