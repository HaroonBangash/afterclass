import Link from "next/link";
import { Suspense } from "react";
import { Logo } from "@/components/brand/brand";
import { ButtonLink } from "@/components/ui/primitives";
import { getActor, homeFor } from "@/lib/session";

const PRIMARY_NAV = [
  { href: "/explore", label: "Find an expert" },
  { href: "/solutions", label: "Solutions" },
  { href: "/services", label: "Services" },
  { href: "/community", label: "Community" },
  { href: "/how-it-works", label: "How it works" },
  { href: "/partners", label: "For partners" },
];

/** Signed-in visitors get a way back to their workspace; everyone else sees sign in / join. */
async function AccountLinks() {
  const actor = await getActor();
  if (actor) {
    return (
      <ButtonLink href={homeFor(actor)} size="sm">
        Open my workspace
      </ButtonLink>
    );
  }
  return <GuestLinks />;
}

function GuestLinks() {
  return (
    <>
      <Link href="/login" className="btn btn-quiet btn-sm hidden sm:inline-flex">
        Sign in
      </Link>
      <ButtonLink href="/register" size="sm">
        Join free
      </ButtonLink>
    </>
  );
}

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-canvas">
      <div className="mx-auto flex max-w-content items-center gap-4 px-5 py-3 sm:px-8">
        <Logo />
        <nav aria-label="Main" className="ml-6 hidden items-center gap-1 lg:flex">
          {PRIMARY_NAV.map((item) => (
            <Link key={item.href} href={item.href} className="rounded-md px-3 py-2 text-[0.9375rem] font-semibold text-ink no-underline hover:bg-lavender">
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <Suspense fallback={<GuestLinks />}>
            <AccountLinks />
          </Suspense>
          {/* Small-screen menu: a native disclosure, so it works without JavaScript. */}
          <details className="group relative lg:hidden">
            <summary className="btn btn-secondary btn-sm cursor-pointer list-none [&::-webkit-details-marker]:hidden" aria-label="Menu">
              <span aria-hidden className="text-lg leading-none group-open:hidden">
                ☰
              </span>
              <span aria-hidden className="hidden text-lg leading-none group-open:inline">
                ✕
              </span>
              <span className="sr-only sm:not-sr-only">Menu</span>
            </summary>
            <nav aria-label="Main, small screens" className="absolute right-0 top-[calc(100%+0.5rem)] w-64 rounded-lg border-[1.5px] border-ink bg-white p-2 shadow-sticker">
              {[...PRIMARY_NAV, { href: "/students", label: "For students" }, { href: "/talent", label: "For talent" }, { href: "/pricing", label: "Pricing and fees" }, { href: "/login", label: "Sign in" }].map(
                (item) => (
                  <Link key={item.href} href={item.href} className="block rounded-md px-3 py-2.5 font-semibold no-underline hover:bg-lavender">
                    {item.label}
                  </Link>
                ),
              )}
            </nav>
          </details>
        </div>
      </div>
    </header>
  );
}

const FOOTER_GROUPS = [
  {
    title: "Explore",
    links: [
      { href: "/explore", label: "Find an expert" },
      { href: "/solutions", label: "AfterClass Solutions" },
      { href: "/services", label: "Explore services" },
      { href: "/community", label: "Community" },
      { href: "/resources", label: "Learning resources" },
      { href: "/how-it-works", label: "How AfterClass works" },
    ],
  },
  {
    title: "For you",
    links: [
      { href: "/students", label: "For students" },
      { href: "/talent", label: "For talent" },
      { href: "/partners", label: "For business partners" },
      { href: "/pricing", label: "Pricing and fees" },
    ],
  },
  {
    title: "Company",
    links: [
      { href: "/about", label: "About AfterClass" },
      { href: "/faq", label: "Frequently asked questions" },
      { href: "/help", label: "Help centre" },
      { href: "/contact", label: "Contact" },
    ],
  },
  {
    title: "Policies",
    links: [
      { href: "/academic-integrity", label: "Academic Integrity Policy" },
      { href: "/community-guidelines", label: "Community Guidelines" },
      { href: "/privacy", label: "Privacy Policy" },
      { href: "/terms", label: "Terms of Service" },
    ],
  },
];

export function SiteFooter() {
  return (
    <footer className="mt-24 bg-band text-white">
      <div className="mx-auto max-w-content px-5 py-14 sm:px-8">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,3fr)]">
          <div>
            <Logo tone="white" />
            <p className="mt-4 max-w-xs text-white/85">Student life is better together.</p>
            <p className="mt-4 max-w-xs text-sm text-white/90">
              AfterClass supports learning. It never completes assessed work, sits exams or fabricates research — for students or for partners.
            </p>
          </div>
          <nav aria-label="Footer" className="grid grid-cols-2 gap-8 sm:grid-cols-4">
            {FOOTER_GROUPS.map((group) => (
              <div key={group.title}>
                <h2 className="font-display text-sm font-bold uppercase tracking-wider text-lime">{group.title}</h2>
                <ul className="mt-2 space-y-0.5">
                  {group.links.map((link) => (
                    <li key={link.href}>
                      <Link href={link.href} className="inline-block py-1.5 text-[0.9375rem] text-white/90 no-underline hover:text-lime hover:underline">
                        {link.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
        </div>
        <div className="mt-12 flex flex-wrap items-center justify-between gap-3 border-t border-white/20 pt-6 text-sm text-white/90">
          <p>AfterClass is a working name; brand clearance is in progress. For adults aged 18 and over.</p>
          <p>Policies shown are draft templates pending legal review.</p>
        </div>
      </div>
    </footer>
  );
}
