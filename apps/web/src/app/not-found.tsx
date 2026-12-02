import type { Metadata } from "next";
import { NotFoundBody } from "@/components/marketing/not-found-body";
import { SiteFooter, SiteHeader } from "@/components/marketing/site-chrome";

export const metadata: Metadata = { title: "Page not found", robots: { index: false } };

/** Fallback for URLs that match no route at all, so it brings its own header and footer. */
export default function NotFound() {
  return (
    <>
      <SiteHeader />
      <main id="main">
        <NotFoundBody />
      </main>
      <SiteFooter />
    </>
  );
}
